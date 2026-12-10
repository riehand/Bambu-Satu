import { createHash, createHmac, randomUUID } from "node:crypto";
import { Buffer } from "node:buffer";
import { z } from "zod";
import { isExpectedAssessmentReportPdf, type AssessmentReportPdfData } from "./pdf-renderer";
export type WorkerDatabase = { $queryRaw<T>(strings: TemplateStringsArray, ...values: unknown[]): PromiseLike<T> };
export type WorkerIO = {
  render(data: AssessmentReportPdfData): Promise<Uint8Array>;
  download(reportId: string): Promise<Uint8Array | null>;
  upload(reportId: string, bytes: Uint8Array): Promise<void>;
};
const reportObjectKeyFor = (id: string) => `reports/${id.toLowerCase()}.pdf`;

const category = z.enum(["NORMAL", "MILD", "MODERATE", "SEVERE", "EXTREMELY_SEVERE"]);
const dimension = z.object({ score: z.number().int().min(0).max(42), category });
const inputSchema = z.object({
  reportId: z.string().uuid(), assessmentSessionId: z.string().uuid(),
  assessmentDate: z.string().datetime({ offset: true }).transform(date => new Date(date).toISOString()),
  scores: z.object({ depression: dimension, anxiety: dimension, stress: dimension,
    wemwbs: z.object({ score: z.number().int().min(14).max(70) }) }),
});
export const digestPdf = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");

// Runs in a separate worker process. Staging supplies its own issuer/kid and key.
export function createReportWorker(db: WorkerDatabase, signingKey: string, io: WorkerIO, identity = { kid: "local-v1", issuer: "wellbeing-local-pdf-worker" }) {
  const running = new Map<string, Promise<{ reportId: string; status: "GENERATED" }>>();
  async function generate(jobId: string) {
    const [row] = await db.$queryRaw<Array<{ data: unknown }>>`SELECT wb_pdf.worker_input(${jobId}::uuid) AS data`;
    const data = inputSchema.parse(row?.data);
    const pending = running.get(data.reportId);
    if (pending) return pending;
    const work = (async () => {
      // The existing renderer is deterministic for the immutable authoritative input.
      // Compare the entire artifact, not only PDF metadata or a browser-supplied digest.
      const expected = await io.render(data);
      const digest = digestPdf(expected);
      let stored = await io.download(data.reportId);
      if (!stored) {
        try { await io.upload(data.reportId, expected); }
        catch { /* A lost response or create-only conflict still requires read-back. */ }
        stored = await io.download(data.reportId);
      }
      if (!stored || stored.length !== expected.length || digestPdf(stored) !== digest
        || !(await isExpectedAssessmentReportPdf(stored, data))) throw new Error("ARTIFACT_UNVERIFIED");
      const [clock] = await db.$queryRaw<Array<{ epoch: bigint }>>`SELECT floor(extract(epoch FROM clock_timestamp()))::bigint AS epoch`;
      const iat = Number(clock.epoch);
      const payload = JSON.stringify({ kid: identity.kid, reportId: data.reportId,
        assessmentSessionId: data.assessmentSessionId, jobId, bucket: "assessment-reports",
        key: reportObjectKeyFor(data.reportId), digest, size: stored.length, nonce: randomUUID(),
        worker: "wb_pdf_worker", iss: identity.issuer, aud: "wellbeing-report-finalization-v1",
        iat, exp: iat + 30, objectIdentity: digest });
      const signature = createHmac("sha256", Buffer.from(signingKey, "hex")).update(payload).digest("hex");
      const [finalized] = await db.$queryRaw<Array<{ id: string }>>`SELECT wb_pdf.finalize(${payload},${signature}) AS id`;
      if (finalized?.id !== data.reportId) throw new Error("FINALIZATION_FAILED");
      return { reportId: data.reportId, status: "GENERATED" as const };
    })();
    running.set(data.reportId, work);
    try { return await work; } finally { running.delete(data.reportId); }
  }
  async function download(ticketId: string) {
    const [row] = await db.$queryRaw<Array<{ data: unknown }>>`SELECT wb_pdf.download_input(${ticketId}::uuid) AS data`;
    const metadata = z.object({ reportId: z.string().uuid(), digest: z.string().regex(/^[a-f0-9]{64}$/),
      size: z.number().int().min(100).max(5242880) }).parse(row?.data);
    const bytes = await io.download(metadata.reportId);
    if (!bytes || bytes.length !== metadata.size || digestPdf(bytes) !== metadata.digest) throw new Error("ARTIFACT_UNAVAILABLE");
    return bytes;
  }
  return { generate, download };
}
