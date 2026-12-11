import { afterAll, expect, it, vi } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { installHostedRuntime, withVerifiedDatabaseRequest, verifiedDatabaseSubject } from "@/lib/dal/context";
vi.stubEnv("WELLBEING_RUNTIME", "hosted");
await installHostedRuntime({} as PrismaClient, "wellbeing-hosted-abcdefghijklmnopqrst-v1", async () => "unused");
afterAll(() => vi.unstubAllEnvs());
const auth = (id: string) => ({
  getSession: async () => ({ data: { session: { access_token: `synthetic-${id}` } }, error: null }),
  getUser: async () => ({ data: { user: { id, email_confirmed_at: "2026-01-01" } }, error: null }),
});
it.each([{ status: 503 }, { status: 429 }, new TypeError("private network detail")])("Auth outage cannot execute database work or masquerade as logout", async error => {
  const work = vi.fn();
  await expect(withVerifiedDatabaseRequest({ ...auth("a"), getUser: async () => ({ data: { user: null }, error }) }, work)).rejects.toThrow("AUTH_UNAVAILABLE");
  expect(work).not.toHaveBeenCalled();
});
it("rejects an expired session and unconfirmed identity before executing work", async () => {
  const work = vi.fn();
  await expect(withVerifiedDatabaseRequest({ ...auth("a"), getSession: async () => ({ data: { session: null }, error: null }) }, work)).rejects.toThrow("AUTH_REQUIRED");
  await expect(withVerifiedDatabaseRequest({ ...auth("a"), getUser: async () => ({ data: { user: { id: "a", email_confirmed_at: null } }, error: null }) }, work)).rejects.toThrow("AUTH_REQUIRED");
  expect(work).not.toHaveBeenCalled();
});
it("concurrent and repeated boundaries never share another user's subject", async () => {
  const subjects = await Promise.all(["a", "b", "a", "c"].map(id => withVerifiedDatabaseRequest(auth(id), async () => {
    await new Promise(resolve => setTimeout(resolve, 2));
    return verifiedDatabaseSubject();
  })));
  expect(subjects).toEqual(["a", "b", "a", "c"]);
  expect(() => verifiedDatabaseSubject()).toThrow("VERIFIED_REQUEST_REQUIRED");
});
