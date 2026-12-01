// Operator-only, read-only revocation probe for one existing nonclinical artifact.
// No upload, refresh, arbitrary path, signed URL, or credential in evidence.
import { Buffer } from "node:buffer";
import { withMachineToken, type MachineConfig } from "./edge-machine-auth";
const path = "assessment-reports/reports/d8b5b4bd-a628-4c55-b34d-8f62d95e7a7f.pdf";
export function verifyEdgeRevocation(machine: MachineConfig) {
  const encoder = new TextEncoder();
  return new Response(new ReadableStream({
    async start(controller) {
      const emit = (event: object) => controller.enqueue(encoder.encode(JSON.stringify({ at: new Date().toISOString(), ...event }) + "\n"));
      try {
        await withMachineToken(machine, async token => {
          const expires = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString()).exp;
          const read = async (fresh: boolean, attempt: number) => {
            const started = Date.now();
            const url = new URL(`${machine.url}/storage/v1/object/authenticated/${path}`);
            // Diagnostic comparison only, not a claimed production revocation fix.
            if (fresh) url.searchParams.set("cacheNonce", crypto.randomUUID());
            const response = await fetch(url, { headers: { apikey: machine.publishableKey, Authorization: `Bearer ${token}`,
              ...(fresh ? { "Cache-Control": "no-cache, no-store" } : {}) },
              cache: "no-store", redirect: "error", signal: AbortSignal.timeout(10000) });
            const evidence: Record<string, unknown> = { step: "READ", attempt, mode: fresh ? "CACHE_BYPASS_COMPARISON" : "SAME_URL",
              http: response.status, durationMs: Date.now() - started, jwtUnexpired: Number.isInteger(expires) && expires > Date.now() / 1000 + 30 };
            for (const header of ["cf-cache-status", "age", "cache-control", "x-cache"]) evidence[header] = response.headers.get(header);
            if (!response.ok) {
              const body = await response.json().catch(() => null);
              // Error code only, never message/body/token/object contents.
              if (typeof body?.code === "string" && /^[A-Za-z_]{1,60}$/.test(body.code)) evidence.code = body.code;
            } else await response.body?.cancel();
            emit(evidence);
            return evidence;
          };
          const before = await read(false, 0);
          if (before.http !== 200 || !before.jwtUnexpired) throw Error("BASELINE_READ_FAILED");
          emit({ step: "READY_FOR_REVOCATION" });
          for (let attempt = 1; attempt <= 30; attempt++) {
            await new Promise(resolve => setTimeout(resolve, 1000));
            const cached = await read(false, attempt);
            if (!cached.jwtUnexpired) throw Error("JWT_EXPIRED_TEST_INVALID");
            if (cached.http !== 200) {
              emit({ step: "SAME_URL_DENIAL_OBSERVED_REQUIRES_OPERATOR_CORRELATION" });
              return;
            }
            const fresh = await read(true, attempt);
            if (fresh.http !== 200) {
              emit({ step: "CACHE_PATH_DIFFERENCE_OBSERVED_NOT_REVOCATION_PASS" });
              return;
            }
          }
          throw Error("SUCCESSFUL_READS_CONTINUED");
        });
        emit({ step: "PROBE_COMPLETE_LOGOUT_PASS" });
      } catch (error) {
        const message = error instanceof Error ? error.message : "";
        emit({ step: "FAILED", reason: /^[A-Z_]{1,70}$/.test(message) ? message : "HTTP_OR_STREAM_FAILURE" });
      } finally { controller.close(); }
    },
  }), { headers: { "Content-Type": "application/x-ndjson", "Cache-Control": "no-store" } });
}
