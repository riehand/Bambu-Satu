// Fixed allowlist: never serialize exception messages, metadata, identity or URLs.
const codes = new Set(["AUTH_REQUIRED", "AUTH_UNAVAILABLE", "PROFILE_UNAVAILABLE", "DATABASE_UNAVAILABLE",
  "SIGNER_UNAVAILABLE", "ACTIVE_PROFILE_REQUIRED", "FORBIDDEN", "P1001", "P1002", "P1008", "P1011", "P2024", "P2028"]);
export function reportFailure(stage: "AUTH_SESSION" | "AUTH_USER" | "AUTH_PROXY" | "PAGE_PROFILE" | "LOGIN_PROFILE" | "ASSESSMENT_API" | "DAL_TRANSACTION" | "DAL_SIGNER", error: unknown) {
  const code = error && typeof error === "object" && "code" in error ? error.code : undefined;
  console.warn("[WellBeing] Request failed", { stage, code: typeof code === "string" && codes.has(code) ? code : "UNAVAILABLE" });
}
