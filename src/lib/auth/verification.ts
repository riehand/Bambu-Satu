// Only explicit session/token rejection is an authentication failure.
// Network errors, rate limits and unknown failures stay unavailable (fail closed).
export function isSessionRejection(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const { code, name, status } = error as { code?: unknown; name?: unknown; status?: unknown };
  if (status === 429 || (typeof status === "number" && status >= 500)) return false;
  return name === "AuthSessionMissingError" ||
    (typeof code === "string" && ["session_not_found", "session_expired", "refresh_token_not_found",
      "bad_jwt", "user_not_found"].includes(code));
}

export function authFailureCode(error: unknown): "AUTH_REQUIRED" | "AUTH_UNAVAILABLE" {
  return isSessionRejection(error) ? "AUTH_REQUIRED" : "AUTH_UNAVAILABLE";
}
