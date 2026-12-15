import { afterAll, beforeEach, expect, it, vi } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { syntheticQuestionSet, fixtureId } from "./fixtures/assessment";
import { contextualPrisma, databaseTransaction, installHostedRuntime, withVerifiedDatabaseRequest } from "@/lib/dal/context";

vi.mock("@/lib/prisma", async () => {
  const { contextualPrisma } = await import("@/lib/dal/context");
  return { prisma: contextualPrisma(() => { throw new Error("NO_FALLBACK"); }) };
});
import { getQuota } from "@/lib/assessment/service";
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: auth() }) }));
import { getCurrentProfile } from "@/lib/auth/session";

const participant = fixtureId(200);
const period = { id: fixtureId(400), name: "Synthetic", startDate: new Date("2020-01-01"), endDate: new Date("2099-12-31"), assessmentLimit: 3 };
const auth = (id = participant) => ({
  getSession: async () => ({ data: { session: { access_token: `synthetic-${id}` } }, error: null }),
  getUser: async () => ({ data: { user: { id, email_confirmed_at: "confirmed" } }, error: null }),
});
let busy = false, serial = 0, rejectContention = true;
const ids = new Map<object, string>();
const sign = vi.fn(async (payload: string) => {
  const claim = JSON.parse(payload);
  ids.set(currentTransactions.get(claim.tx)!, claim.sub);
  return "a".repeat(64);
});
const currentTransactions = new Map<string, object>();
const transaction = vi.fn(async (work: (tx: PrismaClient) => Promise<unknown>, options: unknown) => {
  expect(options).toMatchObject({ maxWait: 5000, timeout: 15000 });
  // Deterministic single-connection saturation, not a simulation of hosted latency.
  if (busy && rejectContention) throw Object.assign(new Error("Unable to start a transaction in the given time."), { name: "PrismaClientKnownRequestError", code: "P2028" });
  busy = true;
  const number = String(++serial);
  const tx = {
    $queryRaw: vi.fn(async (sql: TemplateStringsArray) => {
      if (sql.join().includes("pg_backend_pid")) return [{ pid: 1, tx: number, epoch: BigInt(Math.floor(Date.now() / 1000)) }];
      if (sql.join().includes("wb_guard.subject")) return [{ id: ids.get(tx), role: "PARTICIPANT" }];
      return [{ today: "2026-12-15" }];
    }),
    academicPeriod: { findMany: async () => [period] },
    assessmentSession: { count: async () => 1, findFirst: async () => null },
    assessmentQuestionSet: { findMany: async () => [syntheticQuestionSet()] },
    user: { findUnique: async () => ({ id: ids.get(tx), role: "PARTICIPANT", isActive: true }) },
  };
  currentTransactions.set(number, tx);
  try { return await work(tx as unknown as PrismaClient); }
  finally { busy = false; currentTransactions.delete(number); }
});
vi.stubEnv("WELLBEING_RUNTIME", "hosted");
await installHostedRuntime({ $transaction: transaction } as unknown as PrismaClient, "wellbeing-hosted-abcdefghijklmnopqrst-v1", sign);
beforeEach(() => { transaction.mockClear(); sign.mockClear(); rejectContention = true; });
afterAll(() => vi.unstubAllEnvs());

it("loads authoritative quota using one signed transaction on a single connection", async () => {
  expect(await withVerifiedDatabaseRequest(auth(), () => getQuota(participant))).toMatchObject({ completed: 1, remaining: 2, availability: null });
  expect(transaction).toHaveBeenCalledOnce();
  expect(sign).toHaveBeenCalledOnce();
  expect(transaction.mock.calls[0]).toHaveLength(2);
  expect(transaction.mock.calls[0][1]).toMatchObject({ maxWait: 5000, timeout: 15000 });
});
it("reuses only the live outer signed transaction and never reacquires for quota", async () => {
  await withVerifiedDatabaseRequest(auth(), () => databaseTransaction(() => getQuota(participant)));
  expect(transaction).toHaveBeenCalledOnce();
  expect(sign).toHaveBeenCalledOnce();
});
it("login profile resolution uses one signed transaction, with no cached profile or retries", async () => {
  expect(await getCurrentProfile()).toMatchObject({ id: participant, role: "PARTICIPANT", isActive: true });
  expect(transaction).toHaveBeenCalledOnce();
  expect(sign).toHaveBeenCalledOnce();
  expect(await getCurrentProfile()).toMatchObject({ id: participant });
  expect(transaction).toHaveBeenCalledTimes(2);
});
it("keeps simultaneous identities in distinct transaction contexts", async () => {
  rejectContention = false;
  const proxy = contextualPrisma(() => { throw new Error("NO_FALLBACK"); });
  const people = [participant, fixtureId(201)];
  const profiles = await Promise.all(people.map(id => withVerifiedDatabaseRequest(auth(id), () => databaseTransaction(async () => {
    await Promise.resolve();
    return proxy.user.findUnique({ where: { id } });
  }))));
  expect(profiles.map(p => p?.id)).toEqual(people);
  expect(transaction).toHaveBeenCalledTimes(2);
  await expect(proxy.user.findUnique({ where: { id: participant } })).rejects.toThrow("VERIFIED_REQUEST_REQUIRED");
});
