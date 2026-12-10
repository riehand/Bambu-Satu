// Operator-only, read-only revocation probe for one existing nonclinical artifact.
// Uses production edgeStorage.download() (cacheNonce + no-store); never leaks JWT, secret, or PDF bytes.
import { Buffer } from "node:buffer";
import { withMachineToken, type MachineConfig } from "./edge-machine-auth";
import { edgeStorage } from "./edge-storage";

const fixtureId = "d8b5b4bd-a628-4c55-b34d-8f62d95e7a7f";

export function verifyEdgeRevocation(machine: MachineConfig) {
  const encoder = new TextEncoder();
  return new Response(new ReadableStream({
    async start(controller) {
      const emit = (event: object) => controller.enqueue(encoder.encode(JSON.stringify({ at: new Date().toISOString(), ...event }) + "\n"));
      try {
        await withMachineToken(machine, async token => {
          const expires = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString()).exp;
          let lastMeta: Record<string, unknown> | null = null;
          const instrumentedFetch: typeof fetch = async (input, init) => {
            const started = Date.now();
            const reqUrl = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
            const response = await fetch(input, init);
            const meta: Record<string, unknown> = {
              http: response.status,
              durationMs: Date.now() - started,
              hasCacheNonce: reqUrl.searchParams.has("cacheNonce"),
              fetchCache: init?.cache ?? null,
              jwtUnexpired: Number.isInteger(expires) && expires > Math.floor(Date.now() / 1000) + 30,
            };
            for (const header of ["cf-cache-status", "age", "cache-control", "x-cache"]) {
              meta[header] = response.headers.get(header);
            }
            if (!response.ok) {
              const body = await response.clone().json().catch(() => null);
              if (typeof body?.code === "string" && /^[A-Za-z_]{1,60}$/.test(body.code)) meta.code = body.code;
            }
            lastMeta = meta;
            return response;
          };

          const storage = edgeStorage(machine.url, machine.publishableKey, token, instrumentedFetch);
          const readOnce = async (attempt: number) => {
            lastMeta = null;
            let bytesLength = 0;
            let outcome = "OK";
            try {
              const bytes = await storage.download(fixtureId);
              if (!bytes || bytes.length < 100) outcome = "MISSING_OR_DENIED";
              else bytesLength = bytes.length;
            } catch (err) {
              outcome = err instanceof Error && /^[A-Z_]{1,60}$/.test(err.message) ? err.message : "READ_ERROR";
            }
            const event = { step: "READ", attempt, outcome, bytesLength, ...(lastMeta ?? {}) };
            emit(event);
            return event as Record<string, unknown>;
          };

          const before = await readOnce(0);
          if (before.http !== 200 || before.outcome !== "OK" || !before.jwtUnexpired) throw Error("BASELINE_READ_FAILED");
          emit({ step: "READY_FOR_REVOCATION" });

          for (let attempt = 1; attempt <= 15; attempt++) {
            await new Promise(resolve => setTimeout(resolve, 1000));
            const after = await readOnce(attempt);
            if (!after.jwtUnexpired) throw Error("JWT_EXPIRED_TEST_INVALID");
            if (after.http !== 200) {
              emit({ step: "DENIAL_OBSERVED_REQUIRES_CORRELATION", attempt, http: after.http, code: after.code ?? null, cfCacheStatus: after["cf-cache-status"] ?? null });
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
