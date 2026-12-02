import { timingSafeEqual } from "node:crypto";
import { Buffer } from "node:buffer";
import { z } from "zod";
import { edgeWorkerDatabase } from "./edge-database";
import { withMachineToken, MachineAuthError, type MachineConfig } from "./edge-machine-auth";
import { edgeStorage } from "./edge-storage";
import { verifyEdgeRevocation } from "./edge-revocation-verification";
import { createReportWorker } from "./worker-core";
import { renderAssessmentReportPdf } from "./pdf-renderer";

export type EdgeWorkerConfig = {
  databaseUrl: string; ca: string; requestToken: string; signingKey: string;
  machine: MachineConfig; fonts: { regular: Uint8Array; bold: Uint8Array };
  verification?: { enabled: boolean; token: string };
};
export function createEdgeWorkerHandler(config: EdgeWorkerConfig) {
  if (![config.requestToken, config.signingKey].every(v => /^[a-f0-9]{64}$/.test(v))) throw Error("WORKER_CONFIG");
  let busy = false;
  const reply = (status: number, body: object, retry?: number) => Response.json(body, {
    status, headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", ...(retry ? { "Retry-After": String(retry) } : {}) },
  });
  const tokenMatches = (auth: string, expected: string) =>
    Boolean(expected) && /^[a-f0-9]{64}$/.test(expected) && /^Bearer [a-f0-9]{64}$/.test(auth)
    && timingSafeEqual(Buffer.from(auth.slice(7)), Buffer.from(expected));
  return async (req: Request) => {
    if (req.method !== "POST") return reply(405, { error: "METHOD" });
    const path = new URL(req.url).pathname.replace(/^\/functions\/v1(?=\/)/, "");
    const auth = req.headers.get("authorization") ?? "";
    if (path === "/wellbeing-pdf-worker/verify-revocation" && config.verification?.enabled) {
      if (!tokenMatches(auth, config.verification.token)) return reply(401, { error: "AUTH" });
      if (busy) return reply(429, { error: "BUSY" }, 5);
      busy = true;
      try { return verifyEdgeRevocation(config.machine); } finally { busy = false; }
    }
    if (!tokenMatches(auth, config.requestToken)) return reply(401, { error: "AUTH" });
    // Supabase's gateway may strip /functions/v1 before invoking the isolate.
    const action = path === "/wellbeing-pdf-worker/generate" ? "generate"
      : path === "/wellbeing-pdf-worker/download" ? "download" : null;
    if (!action) return reply(404, { error: "PATH" });
    if (busy) return reply(429, { error: "BUSY" }, 5);
    const reader = req.body?.getReader();
    if (!reader || !req.headers.get("content-type")?.startsWith("application/json")) return reply(400, { error: "BODY" });
    let input: { jobId: string } | { ticketId: string };
    try {
      let text = ""; let size = 0; const decoder = new TextDecoder("utf-8", { fatal: true });
      for (;;) {
        const chunk = await reader.read(); if (chunk.done) break;
        size += chunk.value.length;
        if (size > 1024) { await reader.cancel(); return reply(413, { error: "BODY" }); }
        text += decoder.decode(chunk.value, { stream: true });
      }
      text += decoder.decode();
      const body = JSON.parse(text);
      input = action === "generate" ? z.object({ jobId: z.string().uuid() }).strict().parse(body)
        : z.object({ ticketId: z.string().uuid() }).strict().parse(body);
    } catch { return reply(400, { error: "BODY" }); }
    finally { reader.releaseLock(); }
    busy = true;
    let database: ReturnType<typeof edgeWorkerDatabase> | undefined;
    try {
      database = edgeWorkerDatabase(config.databaseUrl, config.ca);
      await database.verify();
      const db = database.db;
      return await withMachineToken(config.machine, async token => {
        const storage = edgeStorage(config.machine.url, config.machine.publishableKey, token);
        await storage.verifyBucket();
        const worker = createReportWorker(db, config.signingKey, {
          render: data => renderAssessmentReportPdf(data, config.fonts),
          download: storage.download, upload: storage.upload,
        }, { kid: "hosted-v1", issuer: "wellbeing-hosted-bofoowyzlnfhwcstlmgp-pdf-worker" });
        if ("jobId" in input) return reply(200, await worker.generate(input.jobId));
        const bytes = await worker.download(input.ticketId);
        return new Response(new Uint8Array(bytes), { headers: { "Content-Type": "application/pdf",
          "Content-Length": String(bytes.length), "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
      });
    } catch (error) {
      return reply(503, { error: "WORKER_UNAVAILABLE" }, error instanceof MachineAuthError ? error.retryAfter : 30);
    } finally { await database?.close().catch(() => {}); busy = false; }
  };
}
