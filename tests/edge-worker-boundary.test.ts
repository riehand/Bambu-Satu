import { expect, it } from "vitest";
import { createEdgeWorkerHandler, type EdgeWorkerConfig } from "@/lib/reports/edge-worker-handler";
import { edgeWorkerDatabase } from "@/lib/reports/edge-database";
import { edgeWorkerEndpoint } from "@/lib/reports/edge-endpoint";
const config = { requestToken: "a".repeat(64), signingKey: "b".repeat(64) } as EdgeWorkerConfig;
it("removes diagnostic routes and rejects the former acceptance token", async () => {
  const handler = createEdgeWorkerHandler(config);
  const request = (path: string, token: string) => new Request(`https://example.invalid/wellbeing-pdf-worker/${path}`, { method: "POST", headers: { Authorization: `Bearer ${token}` } });
  expect((await handler(request("verify-storage", config.requestToken))).status).toBe(404);
  expect((await handler(request("verify-revocation", config.requestToken))).status).toBe(404);
  expect((await handler(request("verify-database", config.requestToken))).status).toBe(404);
  expect((await handler(request("generate", "c".repeat(64)))).status).toBe(401);
  const disabled = handler;
  expect((await disabled(request("verify-storage", "c".repeat(64)))).status).toBe(401);
  expect((await disabled(request("verify-revocation", "c".repeat(64)))).status).toBe(401);
});
it("rejects unauthenticated requests and unbounded/arbitrary input before database access", async () => {
  const handler = createEdgeWorkerHandler(config);
  const url = "https://example.invalid/functions/v1/wellbeing-pdf-worker/generate";
  expect((await handler(new Request(url, { method: "POST" }))).status).toBe(401);
  const headers = { Authorization: `Bearer ${config.requestToken}`, "Content-Type": "application/json" };
  expect((await handler(new Request(url, { method: "POST", headers, body: JSON.stringify({ scores: {} }) }))).status).toBe(400);
  expect((await handler(new Request(url, { method: "POST", headers, body: "x".repeat(1025) }))).status).toBe(413);
});
it("rejects privileged URL and TLS override query parameters before connecting", () => {
  const base = "aws-0-ap-south-1.pooler.supabase.com:5432/postgres";
  expect(() => edgeWorkerDatabase(`postgresql://postgres.bofoowyzlnfhwcstlmgp:unit@${base}`, "BEGIN CERTIFICATE")).toThrow();
  expect(() => edgeWorkerDatabase(`postgresql://wb_pdf_worker.bofoowyzlnfhwcstlmgp:unit@${base}?sslmode=disable`, "BEGIN CERTIFICATE")).toThrow();
});
it("pins Edge endpoint and preserves function prefix for generate/download", () => {
  const project = "https://bofoowyzlnfhwcstlmgp.supabase.co";
  const base = edgeWorkerEndpoint(`${project}/functions/v1/wellbeing-pdf-worker/`, project);
  expect(new URL("generate", base).pathname).toBe("/functions/v1/wellbeing-pdf-worker/generate");
  expect(() => edgeWorkerEndpoint("https://example.invalid/", project)).toThrow();
});
