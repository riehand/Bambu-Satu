import { createClient } from "@supabase/supabase-js";
const bucket = "assessment-reports";
const maxBytes = 5242880;
export function edgeStorage(url: string, publishableKey: string, token: string, fetchImpl: typeof fetch = fetch) {
  if (url !== "https://bofoowyzlnfhwcstlmgp.supabase.co" || !publishableKey.startsWith("sb_publishable_")) throw Error("STORAGE_CONFIG");
  const client = createClient(url, publishableKey, { accessToken: async () => token,
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: (input, init) => fetchImpl(input, { ...init, redirect: "error", signal: AbortSignal.timeout(15000) }) },
  });
  const key = (id: string) => {
    if (!/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(id)) throw Error("REPORT_ID");
    return `reports/${id.toLowerCase()}.pdf`;
  };
  return {
    async verifyBucket() {
      const { data, error } = await client.storage.getBucket(bucket);
      if (error || !data || data.public || Number(data.file_size_limit) !== maxBytes
        || data.allowed_mime_types?.length !== 1 || data.allowed_mime_types[0] !== "application/pdf") throw Error("PRIVATE_BUCKET_REQUIRED");
    },
    async download(id: string) {
      const { data, error } = await client.storage.from(bucket).download(
        key(id),
        { cacheNonce: crypto.randomUUID() },
        { cache: "no-store" },
      );
      if (error) {
        const e = error as { status?: number; statusCode?: string; code?: string };
        if (Number(e.status ?? e.statusCode) === 404 || ["NoSuchKey", "NotFound"].includes(e.code ?? "")) return null;
        throw Error("STORAGE_READ_FAILED");
      }
      if (data.size > maxBytes) throw Error("PDF_SIZE");
      return new Uint8Array(await data.arrayBuffer());
    },
    async upload(id: string, bytes: Uint8Array) {
      if (bytes.length < 100 || bytes.length > maxBytes || new TextDecoder().decode(bytes.subarray(0, 5)) !== "%PDF-") throw Error("PDF_SIZE_OR_TYPE");
      const { error } = await client.storage.from(bucket).upload(key(id), bytes, { contentType: "application/pdf", cacheControl: "0", upsert: false });
      if (error) throw Error("STORAGE_CREATE_FAILED");
    },
  };
}
