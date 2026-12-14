import { expect, test, type Page } from "@playwright/test";
import { mockAll, views, type ChatbotMode } from "./fixtures/sprint5";

// Phase 9 Sprint 5 (P9-07): regression coverage for the confirmed UI defects fixed in
// this sprint. Vite harness with synthetic fixtures and mocked APIs only: this is not
// evidence of real Next.js runtime behaviour or hosted acceptance.
async function prefs(page: Page, locale: "id" | "en", theme: "light" | "dark" = "light") {
  await page.context().addCookies([{ name: "wb-locale", value: locale, url: "http://127.0.0.1:4173" }, { name: "wb-theme", value: theme, url: "http://127.0.0.1:4173" }]);
}
const top = async (page: Page, selector: string) => (await page.locator(selector).first().boundingBox())!.y;

test("results: chatbot consent follows the findings and next steps and precedes history", async ({ page }) => {
  await mockAll(page, { chatbot: "NONE" });
  await page.goto("/?view=results&consent=approved-synthetic");
  const panel = page.locator(".wb-chatbot");
  await expect(panel).toBeVisible();
  const [scores, nextSteps, consent, history] = await Promise.all([
    top(page, ".wb-score-grid, .wb-score-card"), top(page, ".wb-text-links"), top(page, ".wb-chatbot"), top(page, ".wb-history-row")]);
  expect(scores).toBeLessThan(nextSteps);
  expect(nextSteps).toBeLessThan(consent);
  expect(consent).toBeLessThan(history);
  // Every disclosure is visible before the consent control, and nothing is pre-ticked.
  const checkbox = panel.getByRole("checkbox");
  await expect(checkbox).not.toBeChecked();
  for (const text of [/Chatbot dapat menerima skor DASS-21/, /Jawaban mentah, PDF, dan catatan psikolog tidak dibagikan/, /Izin ini terpisah dari persetujuan pemrosesan asesmen/, "Synthetic test recipient", "Synthetic notice, not approval", "LOCAL SYNTHETIC FIXTURE ONLY"]) {
    const disclosure = panel.getByText(text).first();
    await expect(disclosure).toBeVisible();
    expect((await disclosure.boundingBox())!.y).toBeLessThan((await checkbox.boundingBox())!.y);
  }
  await expect(panel.getByRole("button", { name: "Izinkan chatbot membaca hasil asesmen ini" })).toBeDisabled();
});

const states: [ChatbotMode, string, string][] = [
  ["loading", "Memuat...", "Loading…"], ["NONE", "Belum diberikan", "Not given"], ["ACTIVE", "Aktif", "Active"],
  ["REVOKED", "Dicabut", "Withdrawn"], ["EXPIRED", "Kedaluwarsa", "Expired"], ["UNAVAILABLE", "Tidak tersedia", "Unavailable"],
];
for (const [mode, id, en] of states) test(`chatbot consent ${mode} state is shown in both languages without enabling disabled sharing`, async ({ page }) => {
  await mockAll(page, { chatbot: mode });
  await prefs(page, "en", "dark");
  // Suspended (sharing disabled) configuration: grant must never appear.
  await page.goto("/?view=chatbot-consent");
  const status = page.locator(".wb-chatbot").getByRole("status");
  await expect(status).toContainText(en);
  await expect(page.getByRole("button", { name: "Allow the chatbot to read this assessment result" })).toHaveCount(0);
  await expect(page.getByText(/Granting new permission is switched off/)).toBeVisible();
  // The approved heading and disclosures stay Indonesian and marked as such.
  await expect(page.getByRole("heading", { name: "Bagikan hasil asesmen ke chatbot" })).toHaveAttribute("lang", "id");
  if (mode === "ACTIVE" || mode === "UNAVAILABLE") await expect(page.getByRole("button", { name: "Withdraw permission" })).toBeVisible();
  else await expect(page.getByRole("button", { name: "Withdraw permission" })).toHaveCount(0);
  await page.getByRole("button", { name: "Bahasa Indonesia", exact: true }).first().click();
  await expect(status).toContainText(id);
});

test("chatbot consent shows recipient, purpose, duration and expiry as labelled terms", async ({ page }) => {
  await mockAll(page, { chatbot: "ACTIVE" });
  await page.goto("/?view=chatbot-consent&state=approved-synthetic");
  const terms = page.locator(".wb-chatbot-terms");
  for (const [label, value] of [["Penerima", "Synthetic test recipient"], ["Ruang lingkup pemrosesan", "Synthetic test only"], ["Durasi izin baru", "30 hari sejak pemberian izin."], ["Retensi", "Synthetic notice, not approval"], ["Ketentuan pencabutan", "Per assessment"], ["Referensi persetujuan", "LOCAL SYNTHETIC FIXTURE ONLY"]]) {
    await expect(terms.locator("div", { has: page.locator("dt", { hasText: label }) }).locator("dd")).toHaveText(value);
  }
  await expect(page.locator(".wb-chatbot-expiry")).toContainText("Berlaku hingga");
  await expect(page.getByRole("button", { name: "Cabut izin" })).toBeVisible();
});

test("appointment rows lead with who and when and show localized session labels", async ({ page }) => {
  await mockAll(page);
  await page.goto("/?view=appointments");
  const row = page.locator(".wb-appointment-row").first();
  await expect(row.locator(".wb-appointment-main")).toContainText("Pagi");
  await expect(page.locator(".wb-appointment-list")).not.toContainText("MORNING");
  expect(await top(page, ".wb-appointment-row .wb-appointment-main")).toBeLessThan(await top(page, ".wb-appointment-row .wb-appointment-tools"));
  await page.getByRole("button", { name: "English", exact: true }).first().click();
  await expect(row.locator(".wb-appointment-main")).toContainText("Morning");
  await expect(page.locator(".wb-appointment-list")).not.toContainText("lifecycle");
});

test("psychologist appointment rows localize the session and keep reject secondary", async ({ page }) => {
  await mockAll(page);
  await page.goto("/?view=psychologist-appointments");
  const list = page.locator(".ph-appointments");
  await expect(list).toContainText("Pagi");
  await expect(list).toContainText("Siang");
  await expect(list).not.toContainText("MORNING");
  await expect(page.getByRole("button", { name: "Terima permintaan" })).not.toHaveClass(/secondary/);
  await expect(page.getByRole("button", { name: "Tolak permintaan" })).toHaveClass(/secondary/);
  // The row spans the list width instead of collapsing to its content.
  const row = (await list.locator(".ph-appointment").first().boundingBox())!, main = (await list.locator(".ph-appointment-main").first().boundingBox())!;
  expect(main.width).toBeGreaterThan(row.width * 0.8);
});

test("assessment review is one divided list, not a stack of separate boxes", async ({ page }) => {
  await page.route("**/*", route => new URL(route.request().url()).hostname === "127.0.0.1" ? route.continue() : route.abort());
  await page.goto("/?view=questionnaire&state=review");
  const list = page.locator(".wb-review-list").first();
  await expect(list).toBeVisible();
  const first = list.locator("button").first();
  expect(await first.evaluate(el => getComputedStyle(el).borderTopWidth)).toBe("0px");
  expect(await list.evaluate(el => getComputedStyle(el).borderTopWidth)).toBe("1px");
});

test("sidebar status note sits under its label and logout is a quiet secondary action with a focus ring", async ({ page }) => {
  await mockAll(page);
  await page.goto("/?view=dashboard&state=populated");
  const ai = page.locator(".wb-sidebar nav > a", { has: page.locator("small") });
  const label = await ai.evaluate(el => { const range = document.createRange(); range.selectNodeContents(el.firstChild!); return range.getBoundingClientRect().bottom; });
  const note = (await ai.locator("small").boundingBox())!;
  expect(note.y).toBeGreaterThanOrEqual(label - 1);
  const logout = page.getByRole("button", { name: "Keluar", exact: true });
  expect(await logout.evaluate(el => getComputedStyle(el).backgroundColor)).not.toBe(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--wb-primary")));
  await logout.focus();
  await page.keyboard.press("Shift+Tab"); await page.keyboard.press("Tab");
  expect(await logout.evaluate(el => getComputedStyle(el).outlineStyle)).not.toBe("none");
});

// Long English labels in dark mode at every representative width: no horizontal page overflow.
const widths = [360, 390, 768, 1024, 1440];
for (const view of views) test(`no horizontal overflow: ${view.name} (en/dark, 360–1440)`, async ({ page }) => {
  await mockAll(page, { chatbot: view.chatbot });
  await prefs(page, "en", "dark");
  for (const width of widths) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(view.url);
    await page.waitForLoadState("networkidle").catch(() => {});
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, `${view.name} at ${width}px`).toBeLessThanOrEqual(1);
  }
});
