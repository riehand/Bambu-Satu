import { expect, it, vi } from "vitest";
import { withMachineToken } from "@/lib/reports/edge-machine-auth";
const config = { url: "https://bofoowyzlnfhwcstlmgp.supabase.co", publishableKey: "sb_publishable_unit",
  subject: "00000000-0000-4000-8000-000000000001", email: "machine@example.invalid", password: "unit-only" };
function session(role = "wb_report_storage") {
  const iat = Math.floor(Date.now() / 1000);
  return { user: { id: config.subject }, refresh_token: "never-persist-this",
    access_token: `e30.${Buffer.from(JSON.stringify({ role, sub: config.subject, iss: `${config.url}/auth/v1`, aud: "authenticated", iat, exp: iat + 900 })).toString("base64url")}.unit` };
}
it("uses scoped Auth-issued token then logs out only that session, without refresh", async () => {
  const request = vi.fn().mockResolvedValueOnce(Response.json(session())).mockResolvedValueOnce(new Response(null, { status: 204 }));
  await expect(withMachineToken(config, async () => "done", request)).resolves.toBe("done");
  expect(request).toHaveBeenCalledTimes(2);
  expect(request.mock.calls[1][0]).toBe(`${config.url}/auth/v1/logout?scope=local`);
});
it("logs out even if Storage/job operation fails, and never retries the mutation", async () => {
  const request = vi.fn().mockResolvedValueOnce(Response.json(session())).mockResolvedValueOnce(new Response(null, { status: 204 }));
  const use = vi.fn().mockRejectedValue(Error("JOB_FAILED"));
  await expect(withMachineToken(config, use, request)).rejects.toThrow("JOB_FAILED");
  expect(use).toHaveBeenCalledOnce(); expect(request).toHaveBeenCalledTimes(2);
});
it("denies an ordinary-role token before Storage use and cleans up the session", async () => {
  const request = vi.fn().mockResolvedValueOnce(Response.json(session("authenticated"))).mockResolvedValueOnce(new Response(null, { status: 204 }));
  const use = vi.fn();
  await expect(withMachineToken(config, use, request)).rejects.toThrow("MACHINE_AUTH_UNAVAILABLE");
  expect(use).not.toHaveBeenCalled(); expect(request).toHaveBeenCalledTimes(2);
});
it("propagates bounded rate-limit delay without retrying login", async () => {
  const request = vi.fn().mockResolvedValue(new Response(null, { status: 429, headers: { "Retry-After": "60" } }));
  await expect(withMachineToken(config, vi.fn(), request)).rejects.toMatchObject({ retryAfter: 60 });
  expect(request).toHaveBeenCalledOnce();
});
it("does not report success if session revocation fails", async () => {
  const request = vi.fn().mockResolvedValueOnce(Response.json(session())).mockResolvedValueOnce(new Response(null, { status: 503 }));
  await expect(withMachineToken(config, async () => "persisted", request)).rejects.toThrow("MACHINE_AUTH_UNAVAILABLE");
});
