import { beforeEach, expect, it, vi } from "vitest";

// Synthetic identities only.
const state = vi.hoisted(() => ({ requirePageRole: vi.fn(), getPsychologistProfile: vi.fn() }));
vi.mock("next/navigation", () => ({ unstable_rethrow: (error: unknown) => {
  if (error instanceof Error && error.message.startsWith("NEXT_")) throw error;
} }));
vi.mock("@/lib/auth/session", () => ({
  requirePageRole: state.requirePageRole,
  withApplicationDatabase: (work: () => unknown) => work(),
}));
vi.mock("@/lib/psychologist/service", () => ({ getPsychologistProfile: state.getPsychologistProfile }));
import { loadOwnPsychologistProfile } from "@/lib/psychologist/profile-page";

const account = { id: "synthetic-psychologist", role: "PSYCHOLOGIST", fullName: "Psikolog Uji Sintetis", isActive: true };
const stored = { professionalTitle: "Psikolog", qualification: null, education: null, shortBio: null, areasOfFocus: ["Stres"], consultationMethod: null, consultationLocation: null, languages: [] };

beforeEach(() => {
  vi.resetAllMocks();
  state.requirePageRole.mockResolvedValue(account);
  state.getPsychologistProfile.mockResolvedValue(stored);
});

it("loads only the verified session psychologist's profile", async () => {
  await expect(loadOwnPsychologistProfile()).resolves.toEqual({ fullName: account.fullName, profile: stored, unavailable: false });
  expect(state.requirePageRole).toHaveBeenCalledWith("PSYCHOLOGIST");
  expect(state.getPsychologistProfile).toHaveBeenCalledExactlyOnceWith(account.id);
});

it("returns an empty profile when none has been created yet", async () => {
  state.getPsychologistProfile.mockResolvedValue(null);
  await expect(loadOwnPsychologistProfile()).resolves.toMatchObject({ profile: null, unavailable: false });
});

it("reports a temporary failure instead of an empty editor", async () => {
  state.getPsychologistProfile.mockRejectedValue(new Error("synthetic outage"));
  await expect(loadOwnPsychologistProfile()).resolves.toEqual({ fullName: account.fullName, profile: null, unavailable: true });
});

it.each([["PARTICIPANT", "/participant/dashboard"], ["SUPERADMIN", "/admin/dashboard"], ["unauthenticated", "/auth/login?reason=unauthenticated"]])(
  "denies %s before any profile read", async (_role, destination) => {
    state.requirePageRole.mockRejectedValue(new Error(`NEXT_REDIRECT:${destination}`));
    await expect(loadOwnPsychologistProfile()).rejects.toThrow(`NEXT_REDIRECT:${destination}`);
    expect(state.getPsychologistProfile).not.toHaveBeenCalled();
  });

it("does not turn redirects raised during the read into an unavailable state", async () => {
  state.getPsychologistProfile.mockRejectedValue(new Error("NEXT_REDIRECT:/auth/login?reason=inactive"));
  await expect(loadOwnPsychologistProfile()).rejects.toThrow("NEXT_REDIRECT");
});
