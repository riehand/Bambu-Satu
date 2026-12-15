// Fixed allowlist: never serialize exception messages, metadata, identity or URLs.
const codes = new Set(["AUTH_REQUIRED", "AUTH_UNAVAILABLE", "PROFILE_UNAVAILABLE", "DATABASE_UNAVAILABLE",
  "SIGNER_UNAVAILABLE", "ACTIVE_PROFILE_REQUIRED", "FORBIDDEN", "P1001", "P1002", "P1008", "P1011", "P2024", "P2028"]);
export function reportFailure(stage: "AUTH_SESSION" | "AUTH_USER" | "AUTH_PROXY" | "PAGE_PROFILE" | "LOGIN_PROFILE" | "ASSESSMENT_API" | "DAL_TRANSACTION" | "DAL_SIGNER", error: unknown) {
  const code = error && typeof error === "object" && "code" in error ? error.code : undefined;
  console.warn("[WellBeing] Request failed", { stage, code: typeof code === "string" && codes.has(code) ? code : "UNAVAILABLE" });
}

type TransactionTiming = {
  phase: "ACQUIRE" | "BIND" | "SIGN" | "VERIFY" | "WORK" | "COMMIT";
  elapsedMs: number; acquisitionMs?: number; signerMs?: number;
};
export function reportTransactionFailure(error: unknown, timing: TransactionTiming) {
  if (!error || typeof error !== "object" || !("code" in error) || error.code !== "P2028") {
    reportFailure("DAL_TRANSACTION", error);
    return;
  }
  const meta = "meta" in error && error.meta && typeof error.meta === "object" ? error.meta : null;
  const detail = meta && "error" in meta && typeof meta.error === "string" ? meta.error
    : "message" in error && typeof error.message === "string" ? error.message : "";
  // Inspect known engine wording in memory; never serialize the original error.
  const category = /unable to start a transaction in the given time/i.test(detail) ? "ACQUISITION_TIMEOUT"
    : /expired transaction|transaction.*expired/i.test(detail) ? "EXPIRED"
    : /transaction.*not found/i.test(detail) ? "NOT_FOUND"
    : /transaction.*already closed/i.test(detail) ? "ALREADY_CLOSED" : "OTHER";
  const milliseconds = (value: number | undefined) => value !== undefined && Number.isFinite(value)
    ? Math.min(3600000, Math.max(0, Math.round(value))) : undefined;
  console.warn("[WellBeing] Request failed", {
    stage: "DAL_TRANSACTION", code: "P2028", category, phase: timing.phase,
    elapsedMs: milliseconds(timing.elapsedMs), acquisitionMs: milliseconds(timing.acquisitionMs),
    signerMs: milliseconds(timing.signerMs),
  });
}
