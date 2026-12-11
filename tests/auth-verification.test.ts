import { expect, it, vi } from "vitest";
import { authFailureCode } from "@/lib/auth/verification";
import { reportFailure } from "@/lib/diagnostics";
it.each([{ status: 503 }, { status: 429 }, new TypeError("fetch failed"), { code: "unknown" }])("treats uncertain Auth failure as unavailable", error => {
  expect(authFailureCode(error)).toBe("AUTH_UNAVAILABLE");
});
it.each(["session_not_found", "session_expired", "refresh_token_not_found", "bad_jwt"])("recognizes %s as actual session rejection", code => {
  expect(authFailureCode({ code, status: 401 })).toBe("AUTH_REQUIRED");
});
it("logs only allowlisted codes and stages", () => {
  const log = vi.spyOn(console, "warn").mockImplementation(() => {});
  try {
    reportFailure("AUTH_USER", { code: "secret-token", message: "private URL", meta: { password: "secret" } });
    expect(log).toHaveBeenCalledWith("[WellBeing] Request failed", { stage: "AUTH_USER", code: "UNAVAILABLE" });
  } finally { log.mockRestore(); }
});
