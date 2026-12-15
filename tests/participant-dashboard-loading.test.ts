import { beforeEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ quota: vi.fn(), history: vi.fn() }));
vi.mock("@/lib/auth/session", () => ({ requirePageRole: async () => ({ id: "synthetic", fullName: "Synthetic" }) }));
vi.mock("@/lib/assessment/service", () => ({ getQuota: mocks.quota, getAssessmentHistory: mocks.history }));
vi.mock("@/lib/assessment/page-data", () => ({ loadAssessmentData: async (work: () => Promise<unknown>) => {
  try { return { data: await work(), error: null }; }
  catch { return { data: null, error: "temporary failure", code: "ASSESSMENT_UNAVAILABLE" }; }
} }));
vi.mock("@/components/participant/dashboard", () => ({ DashboardView: () => null }));
vi.mock("@/app/participant/loading", () => ({ default: () => null }));
import Page from "@/app/participant/dashboard/page";
const renderContent = () => (Page().props.children.type as () => Promise<{ props: Record<string, unknown> }>)();
beforeEach(() => { vi.resetAllMocks(); mocks.history.mockResolvedValue([]); });

it("does not compete with quota for the single connection while loading history", async () => {
  let release!: (value: unknown) => void;
  mocks.quota.mockReturnValue(new Promise(resolve => { release = resolve; }));
  const page = renderContent();
  await Promise.resolve();
  await Promise.resolve();
  expect(mocks.quota).toHaveBeenCalledWith("synthetic");
  expect(mocks.history).not.toHaveBeenCalled();
  release({ remaining: 2, availability: null });
  const result = await page;
  expect(result.props.quota).toEqual({ remaining: 2, availability: null });
  expect(result.props.history).toEqual([]);
});
it("preserves a real quota failure while still loading history", async () => {
  mocks.quota.mockRejectedValue(new Error("synthetic failure"));
  const result = await renderContent();
  expect(result.props).toMatchObject({ quota: null, quotaErrorCode: "ASSESSMENT_UNAVAILABLE", history: [], historyError: null });
});
