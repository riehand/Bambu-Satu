import { expect, test, type Page } from "@playwright/test";
import { mkdir } from "node:fs/promises";

// Phase 9 Sprint 2 (P9-04): DASS-21 and WEMWBS introductions.
// Vite harness + synthetic fixtures only; mocked API responses, no hosted backend.
const ok = (data: unknown) => ({ success: true, data });
const labels = (page: Page) => page.locator(".wb-progress-labels");
const progress = (page: Page) => page.getByRole("progressbar");
const summary = (page: Page) => page.locator(".wb-progress-summary");
const next = { name: "Simpan & lanjut", exact: true };

function recordMutations(page: Page) {
  const mutations: string[] = [];
  page.on("request", request => { if (request.method() !== "GET") mutations.push(`${request.method()} ${new URL(request.url()).pathname}`); });
  return mutations;
}
test.beforeEach(async ({ page }) => {
  await page.route("**/*", route => new URL(route.request().url()).hostname === "127.0.0.1" ? route.continue() : route.abort());
});

test("a new assessment opens the DASS-21 introduction without any request", async ({ page }) => {
  const mutations = recordMutations(page);
  await page.goto("/?view=questionnaire");
  const heading = page.getByRole("heading", { level: 1, name: "Kenali perasaan Anda" });
  await expect(heading).toBeFocused();
  await expect(page.getByRole("article").getByText("Bagian 1 dari 2", { exact: true })).toBeVisible();
  await expect(labels(page)).toContainText("Bagian 1 dari 2 · DASS-21");
  await expect(page.getByText("Pada bagian ini, Anda akan menjawab pertanyaan mengenai pengalaman dan perasaan Anda selama satu minggu terakhir.")).toBeVisible();
  const facts = page.locator(".wb-intro-facts");
  await expect(facts).toContainText("Satu minggu terakhir");
  await expect(facts).toContainText("21 pertanyaan");
  await expect(facts).toContainText("0–3");
  // Instrument instructions and response labels are the published set, verbatim.
  await expect(page.locator(".wb-intro-instructions")).toHaveText("Fixture sintetis untuk pengujian. Pilih opsi uji 0–3.");
  await expect(page.locator(".wb-intro-scale li")).toHaveText(["0Opsi uji sintetis 0", "1Opsi uji sintetis 1", "2Opsi uji sintetis 2", "3Opsi uji sintetis 3"]);
  await expect(page.getByText("bukan diagnosis klinis")).toBeVisible();
  await expect(page.getByRole("radio")).toHaveCount(0);
  await expect(labels(page)).toContainText("Pengantar");
  await expect(progress(page)).toHaveAttribute("value", "0");
  await expect(page.getByRole("link", { name: "Kembali", exact: true })).toHaveAttribute("href", "/participant/assessment");
  await page.getByRole("button", { name: "Mulai DASS-21" }).click();
  await expect(labels(page)).toContainText("Pertanyaan 1 dari 21");
  await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
  await expect(progress(page)).toHaveAttribute("value", "0");
  await page.getByRole("button", { name: "Sebelumnya" }).click();
  await expect(heading).toBeFocused();
  expect(mutations).toEqual([]);
});

test("the general introduction keeps consent and leads into the DASS-21 introduction", async ({ page }) => {
  let calls = 0;
  await page.route("**/api/assessment/sessions", route => { calls++; return route.fulfill({ json: ok({ assessmentSessionId: "synthetic-session" }) }); });
  await page.goto("/?view=introduction");
  await expect(page.getByText("35 pertanyaan seluruhnya")).toBeVisible();
  await expect(page.getByRole("button", { name: "Mulai asesmen" })).toBeDisabled();
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Mulai asesmen" }).dblclick();
  await expect(page).toHaveURL(/assessment\/synthetic-session$/);
  expect(calls).toBe(1);
});

test("the last DASS-21 answer must be acknowledged before the WEMWBS introduction, once", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  let release!: () => void, calls = 0;
  const gate = new Promise<void>(resolve => { release = resolve; });
  await page.route("**/answers", async route => {
    calls++; expect(route.request().postDataJSON().expectedRevision).toBe(20);
    await gate; await route.fulfill({ json: ok({ saved: 1, revision: 21 }) });
  });
  await page.goto("/?view=questionnaire&state=dass-last");
  await page.evaluate(() => sessionStorage.setItem("synthetic-revision", "20")); await page.reload();
  await expect(labels(page)).toContainText("Pertanyaan 21 dari 21");
  await expect(progress(page)).toHaveAttribute("value", "20");
  await page.getByRole("radio").nth(2).check();
  await page.getByRole("button", { name: "Lanjut ke WEMWBS" }).click();
  const pending = page.getByRole("button", { name: "Menyimpan jawaban...", exact: true });
  await expect(pending).toHaveAttribute("aria-busy", "true");
  await pending.evaluate(button => { (button as HTMLButtonElement).click(); (button as HTMLButtonElement).click(); });
  expect(await page.locator(".wb-spinner").first().evaluate(el => getComputedStyle(el).animationName)).toBe("none");
  await expect(page.getByText("Bagian DASS-21 telah selesai.")).toHaveCount(0);
  await expect(progress(page)).toHaveAttribute("value", "20");
  release();
  const heading = page.getByRole("heading", { level: 1, name: "Mari lanjut ke bagian berikutnya" });
  await expect(heading).toBeFocused();
  await expect(page.getByText("Bagian DASS-21 telah selesai.")).toBeVisible();
  await expect(page.getByRole("article").getByText("Bagian 2 dari 2", { exact: true })).toBeVisible();
  await expect(labels(page)).toContainText("Bagian 2 dari 2 · WEMWBS");
  await expect(progress(page)).toHaveAttribute("value", "21");
  await expect(summary(page)).toContainText("21 dari 35 jawaban tersimpan");
  await expect(summary(page)).toContainText("DASS-21 21/21 · WEMWBS 0/14");
  const facts = page.locator(".wb-intro-facts");
  await expect(facts).toContainText("Dua minggu terakhir");
  await expect(facts).toContainText("14 pertanyaan");
  await expect(facts).toContainText("1–5");
  await expect(page.locator(".wb-intro-scale li")).toHaveCount(5);
  await expect(page.locator(".wb-intro-instructions")).toHaveText("Fixture sintetis untuk pengujian. Pilih opsi uji 1–5.");
  expect(calls).toBe(1);
  // Starting WEMWBS needs an explicit action and makes no request.
  await page.getByRole("button", { name: "Mulai WEMWBS" }).click();
  await expect(labels(page)).toContainText("Pertanyaan 1 dari 14");
  expect(calls).toBe(1);
});

test("a failed final DASS-21 save keeps the answer, blocks the transition and retries at the same revision", async ({ page }) => {
  let calls = 0;
  await page.route("**/answers", route => {
    calls++; expect(route.request().postDataJSON().expectedRevision).toBe(0);
    return route.fulfill(calls === 1 ? { status: 503, json: { error: { message: "Layanan uji tidak tersedia" } } } : { json: ok({ saved: 1, revision: 1 }) });
  });
  await page.goto("/?view=questionnaire&state=dass-last");
  await page.getByRole("radio").nth(3).check();
  await expect(page.getByRole("alert")).toContainText("Layanan uji tidak tersedia");
  await page.getByRole("button", { name: "Lanjut ke WEMWBS" }).click();
  await expect(page.getByRole("heading", { name: "Mari lanjut ke bagian berikutnya" })).toBeVisible();
  expect(calls).toBe(2);
});

test("a failed save on the transition click never shows the completion statement", async ({ page }) => {
  await page.route("**/answers", route => route.fulfill({ status: 503, json: { error: { message: "Layanan uji tidak tersedia" } } }));
  await page.goto("/?view=questionnaire&state=dass-last");
  await page.getByRole("radio").nth(1).check();
  await page.getByRole("button", { name: "Lanjut ke WEMWBS" }).click();
  await expect(page.getByRole("alert")).toContainText("Layanan uji tidak tersedia");
  await expect(labels(page)).toContainText("Pertanyaan 21 dari 21");
  await expect(page.getByRole("radio").nth(1)).toBeChecked();
  await expect(page.getByText("Bagian DASS-21 telah selesai.")).toHaveCount(0);
  await expect(progress(page)).toHaveAttribute("value", "20");
});

test("a stale revision at the boundary requires reload and does not transition", async ({ page }) => {
  await page.route("**/answers", route => route.fulfill({ status: 409, json: { error: { code: "STALE_REVISION", message: "Jawaban berubah di tab lain." } } }));
  await page.goto("/?view=questionnaire&state=dass-last");
  await page.getByRole("radio").first().check();
  await expect(page.getByRole("button", { name: "Muat ulang jawaban tersimpan" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Lanjut ke WEMWBS" })).toBeDisabled();
  await expect(page.getByRole("heading", { name: "Mari lanjut ke bagian berikutnya" })).toHaveCount(0);
});

test("non-contiguous DASS-21 answers lead back to the gap instead of the WEMWBS introduction", async ({ page }) => {
  await page.route("**/answers", route => route.fulfill({ json: ok({ saved: 1, revision: 1 }) }));
  await page.goto("/?view=questionnaire&state=dass-gap-last");
  await expect(labels(page)).toContainText("Pertanyaan 5 dari 21");
  await page.getByRole("button", { name: /Tinjau semua jawaban/ }).click();
  await page.locator(".wb-review-list button").nth(20).click(); // DASS-21 question 21 from review
  await expect(labels(page)).toContainText("Pertanyaan 21 dari 21");
  await page.getByRole("radio").nth(1).check();
  await expect(page.getByRole("status")).toContainText("Jawaban tersimpan");
  await page.getByRole("button", { name: "Lanjut ke WEMWBS" }).click();
  await expect(labels(page)).toContainText("Pertanyaan 5 dari 21");
  await expect(page.getByRole("status")).toContainText("Masih ada pertanyaan DASS-21 yang belum tersimpan");
  await expect(page.getByText("Bagian DASS-21 telah selesai.")).toHaveCount(0);
  await expect(summary(page)).toContainText("DASS-21 20/21");
});

for (const [state, expected] of [
  ["empty", "intro-dass"], ["wemwbs-only", "intro-dass"], ["saved", "Pertanyaan 2 dari 21"], ["dass-gap", "Pertanyaan 5 dari 21"],
  ["wemwbs", "intro-wemwbs"], ["wemwbs-partial", "Pertanyaan 4 dari 14"], ["review-gap", "Pertanyaan 5 dari 21"], ["review", "review"],
] as const) {
  test(`resume and refresh with ${state} answers opens ${expected}`, async ({ page }) => {
    const mutations = recordMutations(page);
    await page.goto(`/?view=questionnaire&state=${state}`);
    for (const pass of [0, 1]) {
      if (pass) await page.reload();
      if (expected === "intro-dass") await expect(page.getByRole("heading", { name: "Kenali perasaan Anda" })).toBeFocused();
      else if (expected === "intro-wemwbs") {
        await expect(page.getByRole("heading", { name: "Mari lanjut ke bagian berikutnya" })).toBeFocused();
        await expect(progress(page)).toHaveAttribute("value", "21");
      } else if (expected === "review") await expect(page.getByRole("heading", { name: "Siap menyelesaikan check-in?" })).toBeFocused();
      else await expect(labels(page)).toContainText(expected);
    }
    if (state === "wemwbs-only") await expect(summary(page)).toContainText("2 dari 35 jawaban tersimpan");
    if (state === "wemwbs-partial") await expect(labels(page)).toContainText("Bagian 2 dari 2 · WEMWBS");
    expect(mutations).toEqual([]);
  });
}

test("back to DASS-21 keeps saved answers and the boundary is navigable without requests", async ({ page }) => {
  const mutations = recordMutations(page);
  await page.goto("/?view=questionnaire&state=wemwbs");
  await page.getByRole("button", { name: "Kembali ke DASS-21" }).click();
  await expect(labels(page)).toContainText("Pertanyaan 21 dari 21");
  await expect(page.getByRole("radio").nth(1)).toBeChecked();
  await expect(progress(page)).toHaveAttribute("value", "21");
  await page.getByRole("button", { name: "Lanjut ke WEMWBS" }).click();
  await expect(page.getByRole("heading", { name: "Mari lanjut ke bagian berikutnya" })).toBeFocused();
  await page.getByRole("button", { name: "Mulai WEMWBS" }).click();
  await expect(labels(page)).toContainText("Pertanyaan 1 dari 14");
  // Previous from the first WEMWBS question returns to its introduction.
  await page.getByRole("button", { name: "Sebelumnya" }).click();
  await expect(page.getByRole("heading", { name: "Mari lanjut ke bagian berikutnya" })).toBeFocused();
  expect(mutations).toEqual([]);
});

test("review editing at the boundary does not replay the WEMWBS introduction", async ({ page }) => {
  let calls = 0;
  await page.route("**/answers", route => { calls++; return route.fulfill({ json: ok({ saved: 1, revision: 1 }) }); });
  await page.goto("/?view=questionnaire&state=review");
  await page.locator(".wb-review-list button").nth(20).click();
  await expect(labels(page)).toContainText("Pertanyaan 21 dari 21");
  await page.getByRole("radio").nth(3).check();
  await expect(page.getByRole("status")).toContainText("Jawaban tersimpan");
  await page.getByRole("button", { name: "Lanjut ke WEMWBS" }).click();
  await expect(labels(page)).toContainText("Pertanyaan 1 dari 14");
  await expect(page.getByRole("heading", { name: "Mari lanjut ke bagian berikutnya" })).toHaveCount(0);
  await page.getByRole("button", { name: /Tinjau semua jawaban/ }).click();
  await expect(page.locator(".wb-review-list button").nth(20)).toContainText("3 · Opsi uji sintetis 3");
  expect(calls).toBe(1);
});

test("save and exit from the WEMWBS introduction leaves without a mutation", async ({ page }) => {
  const mutations = recordMutations(page);
  await page.goto("/?view=questionnaire&state=wemwbs");
  await page.getByRole("button", { name: "Simpan & lanjut nanti" }).click();
  await expect(page).toHaveURL(/\/participant\/dashboard$/);
  expect(mutations).toEqual([]);
});

test("one session carries both instruments through review, one submission and results", async ({ page }) => {
  const sessions = new Set<string>(); let revision = 0, submits = 0;
  const mutations = recordMutations(page);
  await page.route("**/answers", route => {
    sessions.add(route.request().url().split("/").at(-2)!);
    expect(route.request().postDataJSON().expectedRevision).toBe(revision);
    return route.fulfill({ json: ok({ saved: 1, revision: ++revision }) });
  });
  await page.route("**/submit", route => { submits++; sessions.add(route.request().url().split("/").at(-2)!); expect(route.request().postDataJSON()).toEqual({ expectedRevision: 35 }); return route.fulfill({ json: ok({ status: "COMPLETED" }) }); });
  await page.goto("/?view=questionnaire");
  await page.getByRole("button", { name: "Mulai DASS-21" }).click();
  for (let i = 0; i < 35; i++) {
    await page.getByRole("radio").nth(1).check();
    await expect(page.getByRole("status")).toContainText("Jawaban tersimpan");
    await page.getByRole("button", i === 20 ? { name: "Lanjut ke WEMWBS" } : i === 34 ? { name: "Tinjau jawaban" } : next).click();
    if (i === 20) {
      await expect(page.getByText("Bagian DASS-21 telah selesai.")).toBeVisible();
      await expect(progress(page)).toHaveAttribute("value", "21");
      await page.getByRole("button", { name: "Mulai WEMWBS" }).click();
    }
  }
  await expect(page.locator(".wb-review-list button")).toHaveCount(35);
  await page.getByRole("button", { name: "Kirim & lihat hasil" }).click();
  await page.getByRole("button", { name: "Ya, kirim asesmen" }).click();
  await expect(page).toHaveURL(/\/results$/);
  expect(sessions.size).toBe(1); expect(submits).toBe(1);
  // 35 answer saves and one submit: no session start, no extra score/report call.
  expect(mutations.filter(m => m.endsWith("/answers"))).toHaveLength(35);
  expect(mutations.filter(m => !m.endsWith("/answers"))).toEqual([expect.stringMatching(/\/submit$/)]);
});

test("introduction controls are keyboard operable", async ({ page }) => {
  await page.goto("/?view=questionnaire&state=wemwbs");
  await expect(page.getByRole("heading", { name: "Mari lanjut ke bagian berikutnya" })).toBeFocused();
  const start = page.getByRole("button", { name: "Mulai WEMWBS" });
  for (let i = 0; i < 10 && !(await start.evaluate(el => el === document.activeElement)); i++) await page.keyboard.press("Tab");
  await expect(start).toBeFocused();
  expect(await start.evaluate(el => getComputedStyle(el).outlineStyle)).not.toBe("none");
  await page.keyboard.press("Enter");
  await expect(labels(page)).toContainText("Pertanyaan 1 dari 14");
});

for (const width of [1440, 768, 390]) {
  for (const state of ["empty", "wemwbs"]) {
    test(`${state === "empty" ? "DASS-21" : "WEMWBS"} introduction at ${width}px has no overflow`, async ({ page }) => {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 1024 });
      await page.goto(`/?view=questionnaire&state=${state}`);
      await page.evaluate(() => document.fonts.ready);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      const buttons = page.locator(".wb-intro-actions .wb-button");
      for (const box of await buttons.evaluateAll(els => els.map(el => el.getBoundingClientRect().height))) expect(box).toBeGreaterThanOrEqual(40);
      await mkdir("test-results/phase9-sprint2", { recursive: true });
      await page.screenshot({ path: `test-results/phase9-sprint2/${state === "empty" ? "dass21" : "wemwbs"}-intro-${width}.png`, fullPage: true });
    });
  }
}
