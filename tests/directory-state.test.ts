import { describe, expect, it } from "vitest";
import { directoryHref, directorySearch, parseDirectoryState, psychologistDetailHref } from "@/lib/psychologist/directory-state";

const id = "00000000-0000-4000-8000-000000000902";

describe("participant directory URL state", () => {
  it("keeps supported filters and page across directory -> detail -> back", () => {
    const state = parseDirectoryState({ focus: "Stres", language: "Indonesia", page: "2" });
    expect(state).toEqual({ page: 2, focus: "Stres", language: "Indonesia" });
    const detail = new URL(psychologistDetailHref(id, state), "https://wellbeing.test");
    expect(detail.pathname).toBe(`/participant/psychologists/${id}`);
    expect(directoryHref(parseDirectoryState(detail.searchParams))).toBe("/participant/psychologists?focus=Stres&language=Indonesia&page=2");
  });
  it("falls back to the plain directory without prior state", () => {
    expect(parseDirectoryState({})).toEqual({ page: 1, focus: undefined, language: undefined });
    expect(directorySearch(parseDirectoryState({}))).toBe("");
    expect(directoryHref(parseDirectoryState({}))).toBe("/participant/psychologists");
  });
  it("drops unsupported keys, including any return URL", () => {
    const state = parseDirectoryState({ returnTo: "https://evil.example", next: "//evil.example", sort: "x", focus: "Kecemasan" });
    expect(directoryHref(state)).toBe("/participant/psychologists?focus=Kecemasan");
  });
  it.each([["0"], ["-1"], ["abc"], ["1.5"], ["999999"], [""], ["1e3"]])("normalises invalid page %j to 1", page => {
    expect(parseDirectoryState({ page }).page).toBe(1);
  });
  it("clamps very large pages and takes the first array value", () => {
    expect(parseDirectoryState({ page: "99999" }).page).toBe(10000);
    expect(parseDirectoryState({ page: ["3", "4"], focus: ["A", "B"] })).toMatchObject({ page: 3, focus: "A" });
  });
  it("trims, collapses whitespace, strips control characters and limits text to 50 characters", () => {
    expect(parseDirectoryState({ focus: "  Stres \n\t kerja  " }).focus).toBe("Stres kerja");
    expect(parseDirectoryState({ focus: "a\u0000b" }).focus).toBe("a b");
    expect(parseDirectoryState({ language: "x".repeat(80) }).language).toHaveLength(50);
    expect(parseDirectoryState({ focus: "   " }).focus).toBeUndefined();
  });
  it("encodes values so they cannot change the path or add parameters", () => {
    const href = directoryHref(parseDirectoryState({ focus: "a&page=9#/../admin" }));
    expect(href.startsWith("/participant/psychologists?")).toBe(true);
    const url = new URL(href, "https://wellbeing.test");
    expect(url.pathname).toBe("/participant/psychologists");
    expect([...url.searchParams.keys()]).toEqual(["focus"]);
    expect(url.hash).toBe("");
  });
  it("omits page 1 from links", () => {
    expect(directorySearch({ page: 1, focus: "Stres" })).toBe("?focus=Stres");
  });
});
