import { beforeEach, describe, expect, it, vi } from "vitest";

// Post-deployment hotfix: session-aware back navigation on public pages and the
// own-password change for every role. Synthetic identities only; no network.
const mocks = vi.hoisted(() => ({
  profile: vi.fn(), cookies: vi.fn(), report: vi.fn(), connection: vi.fn(),
  verifierSignIn: vi.fn(), verifierSignOut: vi.fn(), createVerifier: vi.fn(),
  updateUser: vi.fn(), sessionSignOut: vi.fn(),
}));
vi.mock("next/headers", () => ({ cookies: async () => ({ getAll: mocks.cookies }) }));
vi.mock("next/server", async importOriginal => ({ ...await importOriginal<typeof import("next/server")>(), connection: mocks.connection }));
vi.mock("next/navigation", () => ({ unstable_rethrow: () => {}, redirect: (url: string) => { throw new Error(`REDIRECT:${url}`); } }));
vi.mock("@/lib/diagnostics", () => ({ reportFailure: mocks.report }));
vi.mock("@/lib/auth/session", async importOriginal => ({ ...await importOriginal<typeof import("@/lib/auth/session")>(), getCurrentProfile: mocks.profile }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { updateUser: mocks.updateUser, signOut: mocks.sessionSignOut } }) }));
vi.mock("@supabase/supabase-js", () => ({ createClient: mocks.createVerifier }));

import { AuthError } from "@/lib/auth/session";
import { visitorBackTarget } from "@/lib/auth/visitor";
import { passwordIssues, passwordChangeSchema } from "@/lib/validations/account";
import { POST } from "@/app/api/account/password/route";
import { dictionaries } from "@/lib/i18n";

const origin = "http://localhost:3000";
const user = { id: "00000000-0000-4000-8000-000000000001", email: "synthetic.participant@example.test", role: "PARTICIPANT", isActive: true };
const sessionCookie = [{ name: "sb-127-auth-token", value: "synthetic" }];
const current = "Synthetic-Current-1!";
const strong = "Synthetic-New-Pass-2?";
const valid = { currentPassword: current, newPassword: strong, confirmPassword: strong };
function call(body: unknown, headers: Record<string, string> = {}) {
  return POST(new Request(`${origin}/api/account/password`, {
    method: "POST", headers: { origin, "content-type": "application/json", ...headers }, body: typeof body === "string" ? body : JSON.stringify(body),
  }));
}

beforeEach(() => {
  vi.resetAllMocks();
  process.env.SITE_URL = origin;
  process.env.NEXT_PUBLIC_SUPABASE_URL = "http://127.0.0.1:54321";
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "synthetic-publishable";
  mocks.cookies.mockReturnValue(sessionCookie);
  mocks.profile.mockResolvedValue(user);
  mocks.createVerifier.mockReturnValue({ auth: { signInWithPassword: mocks.verifierSignIn, signOut: mocks.verifierSignOut } });
  mocks.verifierSignIn.mockResolvedValue({ data: { user: { id: user.id } }, error: null });
  mocks.verifierSignOut.mockResolvedValue({ error: null });
  mocks.updateUser.mockResolvedValue({ data: { user: { id: user.id } }, error: null });
  mocks.sessionSignOut.mockResolvedValue({ error: null });
});

describe("back navigation from /help and /privacy", () => {
  it("waits for an incoming request before resolving session or profile", async () => {
    let release!: () => void;
    mocks.connection.mockReturnValue(new Promise<void>(resolve => { release = resolve; }));
    const target = visitorBackTarget();
    await Promise.resolve();
    expect(mocks.connection).toHaveBeenCalledOnce();
    expect(mocks.cookies).not.toHaveBeenCalled();
    expect(mocks.profile).not.toHaveBeenCalled();
    release();
    expect(await target).toBe("participant");
  });
  it("sends visitors without a session cookie to the landing page without contacting Auth", async () => {
    mocks.cookies.mockReturnValue([{ name: "wb-theme", value: "dark" }, { name: "wb-locale", value: "en" }]);
    expect(await visitorBackTarget()).toBe("home");
    expect(mocks.profile).not.toHaveBeenCalled();
  });
  it.each([["PARTICIPANT", "participant"], ["PSYCHOLOGIST", "psychologistDashboard"], ["SUPERADMIN", "adminDashboard"]])
  ("sends a verified %s to their own dashboard", async (role, target) => {
    mocks.profile.mockResolvedValue({ ...user, role });
    expect(await visitorBackTarget()).toBe(target);
  });
  it("accepts chunked Supabase session cookies", async () => {
    mocks.cookies.mockReturnValue([{ name: "sb-bofoowyzlnfhwcstlmgp-auth-token.0", value: "a" }, { name: "sb-bofoowyzlnfhwcstlmgp-auth-token.1", value: "b" }]);
    mocks.profile.mockResolvedValue({ ...user, role: "PSYCHOLOGIST" });
    expect(await visitorBackTarget()).toBe("psychologistDashboard");
  });
  it.each(["unauthenticated", "inactive", "profile", "forbidden"] as const)("treats an Auth rejection (%s) as a visitor", async reason => {
    mocks.profile.mockRejectedValue(new AuthError(reason));
    expect(await visitorBackTarget()).toBe("home");
  });
  it("does not treat a transient Auth failure as logout", async () => {
    mocks.profile.mockRejectedValue(Object.assign(new Error("fetch failed"), { status: 503 }));
    expect(await visitorBackTarget()).toBe("participant");
    expect(mocks.report).toHaveBeenCalledWith("PAGE_PROFILE", expect.anything());
  });
  it("labels every authenticated destination 'Kembali ke dashboard' / 'Back to dashboard'", () => {
    for (const key of ["participant", "psychologistDashboard", "adminDashboard"] as const) {
      expect(dictionaries.id.common.back[key]).toBe("Kembali ke dashboard");
      expect(dictionaries.en.common.back[key]).toBe("Back to dashboard");
    }
    expect(dictionaries.id.common.back.home).toBe("Kembali ke beranda");
  });
});

describe("password strength rules", () => {
  it("rejects the shared onboarding password and other weak values", () => {
    expect(passwordIssues("12345678")).toEqual(expect.arrayContaining(["length", "lower", "upper", "symbol"]));
    expect(passwordIssues("alllowercase-only")).toEqual(expect.arrayContaining(["upper", "number"]));
    expect(passwordIssues(strong)).toEqual([]);
    expect(passwordIssues(`Aa1!${"é".repeat(40)}`)).toContain("maxBytes");
  });
  it("requires matching confirmation and a different password", () => {
    expect(passwordChangeSchema.safeParse({ ...valid, confirmPassword: `${strong}x` }).success).toBe(false);
    expect(passwordChangeSchema.safeParse({ currentPassword: strong, newPassword: strong, confirmPassword: strong }).success).toBe(false);
    expect(passwordChangeSchema.safeParse({ ...valid, role: "SUPERADMIN" }).success).toBe(false);
  });
});

describe("POST /api/account/password", () => {
  it("reauthenticates, updates through the user's own session and revokes other sessions", async () => {
    const response = await call(valid);
    const text = await response.text();
    expect(response.status).toBe(200);
    expect(JSON.parse(text)).toMatchObject({ success: true, data: { otherSessionsRevoked: true } });
    expect(mocks.createVerifier).toHaveBeenCalledWith("http://127.0.0.1:54321", "synthetic-publishable", { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
    expect(mocks.verifierSignIn).toHaveBeenCalledWith({ email: user.email, password: current });
    expect(mocks.verifierSignOut).toHaveBeenCalledWith({ scope: "local" });
    expect(mocks.updateUser).toHaveBeenCalledWith({ password: strong, current_password: current });
    expect(mocks.sessionSignOut).toHaveBeenCalledWith({ scope: "others" });
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(text).not.toContain(current);
    expect(text).not.toContain(strong);
  });
  it("rejects a cross-origin request before reading the session", async () => {
    const response = await call(valid, { origin: "https://attacker.example" });
    expect(response.status).toBe(403);
    expect(mocks.profile).not.toHaveBeenCalled();
    expect(mocks.updateUser).not.toHaveBeenCalled();
  });
  it("rejects unauthenticated and inactive callers", async () => {
    mocks.profile.mockRejectedValueOnce(new AuthError("unauthenticated"));
    expect((await call(valid)).status).toBe(401);
    mocks.profile.mockRejectedValueOnce(new AuthError("inactive"));
    const inactive = await call(valid);
    expect(inactive.status).toBe(403);
    expect((await inactive.json()).error.code).toBe("ACCOUNT_INACTIVE");
    expect(mocks.verifierSignIn).not.toHaveBeenCalled();
  });
  it("rejects non-JSON, oversized and unknown-field bodies", async () => {
    expect((await call(valid, { "content-type": "text/plain" })).status).toBe(415);
    expect((await call({ ...valid, currentPassword: "x".repeat(2100) })).status).toBe(413);
    expect((await call({ ...valid, userId: "00000000-0000-4000-8000-000000000002" })).status).toBe(400);
    expect(mocks.verifierSignIn).not.toHaveBeenCalled();
  });
  it("returns field-level codes for weak, mismatched and unchanged passwords", async () => {
    expect((await (await call({ ...valid, newPassword: "12345678", confirmPassword: "12345678" })).json()).error).toMatchObject({ code: "WEAK_PASSWORD", field: "newPassword" });
    expect((await (await call({ ...valid, confirmPassword: "Different-Pass-3!" })).json()).error).toMatchObject({ code: "PASSWORD_MISMATCH", field: "confirmPassword" });
    expect((await (await call({ currentPassword: strong, newPassword: strong, confirmPassword: strong })).json()).error).toMatchObject({ code: "SAME_PASSWORD" });
    expect(mocks.updateUser).not.toHaveBeenCalled();
  });
  it("does not update when the current password is wrong", async () => {
    mocks.verifierSignIn.mockResolvedValue({ data: { user: null }, error: { code: "invalid_credentials", status: 400 } });
    const response = await call(valid);
    expect(response.status).toBe(400);
    expect((await response.json()).error).toMatchObject({ code: "CURRENT_PASSWORD_INVALID", field: "currentPassword" });
    expect(mocks.updateUser).not.toHaveBeenCalled();
  });
  it("refuses when the reauthenticated identity differs from the session", async () => {
    mocks.verifierSignIn.mockResolvedValue({ data: { user: { id: "00000000-0000-4000-8000-000000000009" } }, error: null });
    expect((await call(valid)).status).toBe(401);
    expect(mocks.verifierSignOut).toHaveBeenCalledWith({ scope: "local" });
    expect(mocks.updateUser).not.toHaveBeenCalled();
  });
  it.each([
    ["reauthentication_needed", 400, 403, "REAUTHENTICATION_REQUIRED"],
    ["weak_password", 422, 422, "WEAK_PASSWORD"],
    ["same_password", 422, 422, "SAME_PASSWORD"],
    ["over_request_rate_limit", 429, 429, "RATE_LIMITED"],
    ["session_not_found", 403, 401, "AUTH_REQUIRED"],
    ["unexpected_failure", 500, 503, "AUTH_UNAVAILABLE"],
  ])("maps Supabase update error %s safely", async (code, status, expected, appCode) => {
    mocks.updateUser.mockResolvedValue({ data: { user: null }, error: { code, status, message: `secret detail ${strong}` } });
    const response = await call(valid);
    const text = await response.text();
    expect(response.status).toBe(expected);
    expect(JSON.parse(text).error.code).toBe(appCode);
    expect(text).not.toContain(strong);
    expect(mocks.sessionSignOut).not.toHaveBeenCalled();
  });
  it("still reports success if other sessions could not be revoked explicitly", async () => {
    mocks.sessionSignOut.mockResolvedValue({ error: { status: 503 } });
    expect((await (await call(valid)).json()).data).toEqual({ otherSessionsRevoked: false });
  });
  it("never logs a password", async () => {
    const spies = [vi.spyOn(console, "log"), vi.spyOn(console, "warn"), vi.spyOn(console, "error")];
    mocks.updateUser.mockRejectedValue(new Error(`boom ${strong}`));
    await call(valid);
    for (const spy of spies) expect(JSON.stringify(spy.mock.calls)).not.toContain(strong);
    expect(JSON.stringify(mocks.report.mock.calls)).not.toContain(strong);
  });
});
