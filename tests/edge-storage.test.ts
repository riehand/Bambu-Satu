import { beforeEach, expect, it, vi } from "vitest";
const mock = vi.hoisted(() => ({ upload: vi.fn(), download: vi.fn(), bucket: vi.fn(), from: vi.fn() }));
vi.mock("@supabase/supabase-js", () => ({ createClient: () => ({ storage: {
  getBucket: mock.bucket, from: mock.from,
} }) }));
import { edgeStorage } from "@/lib/reports/edge-storage";
const id = "00000000-0000-4000-8000-000000000001";
const storage = () => edgeStorage("https://bofoowyzlnfhwcstlmgp.supabase.co", "sb_publishable_unit", "unit-token");
beforeEach(() => {
  vi.resetAllMocks(); mock.from.mockReturnValue({ upload: mock.upload, download: mock.download });
  mock.upload.mockResolvedValue({ error: null });
});
it("pins private PDF-only 5 MiB bucket and uploads create-only with no update/delete interface", async () => {
  mock.bucket.mockResolvedValue({ data: { public: false, file_size_limit: 5242880, allowed_mime_types: ["application/pdf"] } });
  const adapter = storage(); await adapter.verifyBucket();
  const bytes = new TextEncoder().encode("%PDF-" + "nonclinical".repeat(20));
  await adapter.upload(id, bytes);
  expect(mock.from).toHaveBeenCalledWith("assessment-reports");
  expect(mock.upload).toHaveBeenCalledWith(`reports/${id}.pdf`, bytes, { contentType: "application/pdf", cacheControl: "0", upsert: false });
  expect(adapter).not.toHaveProperty("delete"); expect(adapter).not.toHaveProperty("update");
});
it("rejects wrong bucket metadata, path traversal and oversized PDFs", async () => {
  mock.bucket.mockResolvedValue({ data: { public: true } });
  await expect(storage().verifyBucket()).rejects.toThrow();
  await expect(storage().download("../other-bucket")).rejects.toThrow();
  await expect(storage().upload(id, new Uint8Array(5242881))).rejects.toThrow();
  expect(mock.upload).not.toHaveBeenCalled();
});
it("does not misclassify an RLS denial as a missing object", async () => {
  mock.download.mockResolvedValue({ error: { status: 403 } });
  await expect(storage().download(id)).rejects.toThrow("STORAGE_READ_FAILED");
});
