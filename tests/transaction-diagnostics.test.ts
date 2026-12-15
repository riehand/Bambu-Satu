import { afterEach, expect, it, vi } from "vitest";
import { reportTransactionFailure } from "@/lib/diagnostics";

afterEach(() => vi.restoreAllMocks());
it.each([
  ["Unable to start a transaction in the given time.", "ACQUISITION_TIMEOUT"],
  ["Transaction already closed: A query cannot be executed on an expired transaction.", "EXPIRED"],
  ["Transaction already closed: committed.", "ALREADY_CLOSED"],
  ["Transaction not found. Transaction ID is invalid.", "NOT_FOUND"],
  ["Unrecognized engine failure.", "OTHER"],
])("classifies %s without exposing the engine message", (detail, category) => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  reportTransactionFailure({ code: "P2028", meta: { error: detail, query: "PRIVATE_SQL", parameters: "PRIVATE_IDENTITY" }, message: "PRIVATE_CREDENTIAL" },
    { phase: "WORK", elapsedMs: 100.4, acquisitionMs: 10.2, signerMs: 20.8 });
  expect(warn).toHaveBeenCalledWith("[WellBeing] Request failed", {
    stage: "DAL_TRANSACTION", code: "P2028", category, phase: "WORK", elapsedMs: 100, acquisitionMs: 10, signerMs: 21,
  });
  expect(JSON.stringify(warn.mock.calls)).not.toMatch(/PRIVATE_|Transaction already closed|Unrecognized engine/);
});
it("handles missing metadata and does not infer a timeout from P2028 alone", () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  reportTransactionFailure({ code: "P2028" }, { phase: "ACQUIRE", elapsedMs: Infinity });
  expect(warn.mock.calls[0][1]).toMatchObject({ category: "OTHER", elapsedMs: undefined });
});
it("retains allowlisted diagnostics for other failures", () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  reportTransactionFailure({ code: "P2024", message: "PRIVATE_SQL" }, { phase: "ACQUIRE", elapsedMs: 1 });
  expect(warn).toHaveBeenCalledWith("[WellBeing] Request failed", { stage: "DAL_TRANSACTION", code: "P2024" });
});
