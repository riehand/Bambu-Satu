// Temporary operator-only acceptance path. No assessment, report ledger, or clinical data.
import { PDFDocument } from "pdf-lib";
import { createHash } from "node:crypto";
import { Buffer } from "node:buffer";
import { createClient } from "@supabase/supabase-js";
import { withMachineToken, type MachineConfig } from "./edge-machine-auth";
import { edgeStorage } from "./edge-storage";

export function verifyEdgeStorage(machine: MachineConfig, fixtureId: string, crossBucket: boolean) {
  if (!/^[a-f0-9-]{36}$/.test(fixtureId)) throw Error("VERIFICATION_CONFIG");
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const emit = (step: string) => controller.enqueue(encoder.encode(JSON.stringify({ step }) + "\n"));
      try {
        await withMachineToken(machine, async token => {
          const expires = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString()).exp;
          const client = createClient(machine.url, machine.publishableKey, { accessToken: async () => token,
            auth: { persistSession: false, autoRefreshToken: false },
            global: { fetch: (url, init) => fetch(url, { ...init, redirect: "error", signal: AbortSignal.timeout(10000) }) } });
          const storage = edgeStorage(machine.url, machine.publishableKey, token);
          await storage.verifyBucket(); emit("PRIVATE_BUCKET_PASS");
          const pdf = await PDFDocument.create();
          pdf.addPage().drawText("WellBeing Hub NONCLINICAL storage acceptance. No assessment or score.");
          const bytes = await pdf.save();
          const hash = (value: Uint8Array) => createHash("sha256").update(value).digest("hex");
          const path = `reports/${fixtureId}.pdf`, objects = client.storage.from("assessment-reports");
          await storage.upload(fixtureId, bytes); emit("CREATE_PASS");
          const read = await storage.download(fixtureId);
          if (!read || hash(read) !== hash(bytes)) throw Error("HASH_FAILED");
          emit("READBACK_SHA256_PASS");
          if (!(await objects.upload(path, bytes, { contentType: "application/pdf", upsert: false })).error) throw Error("DUPLICATE_ALLOWED");
          emit("CREATE_ONLY_PASS");
          if (!(await objects.update(path, bytes, { contentType: "application/pdf" })).error) throw Error("UPDATE_ALLOWED");
          emit("UPDATE_DENIED");
          await objects.remove([path]);
          const retained = await storage.download(fixtureId);
          if (!retained || hash(retained) !== hash(bytes)) throw Error("DELETE_ALLOWED");
          emit("DELETE_DENIED_OBJECT_PRESERVED");
          const anonymous = createClient(machine.url, machine.publishableKey, { auth: { persistSession: false, autoRefreshToken: false } });
          if (!(await anonymous.storage.from("assessment-reports").download(path)).error) throw Error("ANONYMOUS_READ_ALLOWED");
          emit("ANONYMOUS_READ_DENIED");
          if (crossBucket) {
            const other = client.storage.from("wellbeing-worker-isolation-test");
            // Operator verifies this exact nonclinical control exists before enabling us.
            const readControl = await other.download("reports/0d2b3cd3-c61a-4a92-852d-7b735f1b319b.pdf");
            if (!readControl.error) throw Error("CROSS_BUCKET_READ_ALLOWED");
            const readStatus = Number((readControl.error as { statusCode?: string; status?: number }).statusCode ?? (readControl.error as { status?: number }).status);
            if (![400, 403, 404].includes(readStatus)) throw Error("CROSS_BUCKET_READ_DENIAL_NOT_CONFIRMED");
            emit("CROSS_BUCKET_EXISTING_CONTROL_READ_DENIED");
            const denied = await other.upload(path, bytes, { contentType: "application/pdf", upsert: false });
            if (!denied.error || Number((denied.error as { statusCode?: string }).statusCode) !== 403) throw Error("CROSS_BUCKET_DENIAL_NOT_CONFIRMED");
            emit("CROSS_BUCKET_CREATE_DENIED_403");
          } else emit("CROSS_BUCKET_NOT_TESTED");
          // Operator disables the registry on receiving this event; JWT never leaves Edge.
          emit("READY_FOR_REVOCATION");
          for (let attempt = 0; attempt < 30; attempt++) {
            await new Promise(resolve => setTimeout(resolve, 1000));
            const after = await objects.download(path);
            if (after.error) {
              const status = Number((after.error as { statusCode?: string; status?: number }).statusCode ?? (after.error as { status?: number }).status);
              if (![400, 403, 404].includes(status)) throw Error("REVOCATION_DENIAL_NOT_CONFIRMED");
              if (!Number.isInteger(expires) || expires <= Math.floor(Date.now() / 1000) + 30) throw Error("JWT_EXPIRED_REVOCATION_NOT_PROVEN");
              emit("JWT_STILL_UNEXPIRED");
              // Existing JWT could read this exact object immediately before disable.
              emit("EXISTING_JWT_READ_REVOKED");
              return;
            }
          }
          throw Error("REVOCATION_TIMEOUT");
        });
        emit("STORAGE_VERIFICATION_COMPLETE_LOGOUT_PASS");
      } catch (error) {
        emit("FAILED");
        const message = error instanceof Error ? error.message : "";
        emit(/^[A-Z_]{1,70}$/.test(message) ? message : "SANITIZED_STORAGE_FAILURE");
      } finally { controller.close(); }
    },
  });
  return new Response(stream, { headers: { "Content-Type": "application/x-ndjson", "Cache-Control": "no-store" } });
}
