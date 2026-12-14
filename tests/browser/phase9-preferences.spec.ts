import { expect, test, type Page } from "@playwright/test";
import { mkdir } from "node:fs/promises";

// Phase 9 Sprint 4 (P9-06): language and theme preferences. Vite harness with
// synthetic fixtures and mocked API responses only: no database, no hosted
// Supabase and no real user data. Server-side rendering of the preference
// script is covered by tests/i18n-preferences.test.ts; this suite covers the
// client behaviour, layout and in-progress workflows.
const ok = (data: unknown) => ({ success: true, data });
const shots = "test-results/phase9-sprint4";
const combos = [["id", "light"], ["id", "dark"], ["en", "light"], ["en", "dark"]] as const;
const viewports = { desktop: { width: 1280, height: 900 }, tablet: { width: 820, height: 1100 }, mobile: { width: 390, height: 844 } } as const;

test.beforeEach(async ({ page }) => {
  await page.route("**/*", route => new URL(route.request().url()).hostname === "127.0.0.1" ? route.continue() : route.abort());
});

const html = (page: Page) => page.locator("html");
const langButton = (page: Page, name: "Bahasa Indonesia" | "English") => page.getByRole("button", { name, exact: true }).first();
const themeButton = (page: Page, name: RegExp) => page.getByRole("button", { name }).first();
async function cookies(page: Page) {
  return Object.fromEntries((await page.context().cookies()).map(cookie => [cookie.name, cookie]));
}
async function setPreferences(page: Page, locale: string, theme: string) {
  await page.context().addCookies([{ name: "wb-locale", value: locale, url: "http://127.0.0.1:4173" }, { name: "wb-theme", value: theme, url: "http://127.0.0.1:4173" }]);
}
const noHorizontalScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
const background = (page: Page) => page.evaluate(() => getComputedStyle(document.body).backgroundColor || getComputedStyle(document.documentElement).backgroundColor);

// ---------- Defaults, toggles, independence and persistence ----------

test("defaults to Indonesian and light with the controls reporting their state", async ({ page }) => {
  await page.goto("/?view=landing");
  await expect(html(page)).toHaveAttribute("lang", "id");
  await expect(html(page)).toHaveAttribute("data-theme", "light");
  await expect(langButton(page, "Bahasa Indonesia")).toHaveAttribute("aria-pressed", "true");
  await expect(langButton(page, "English")).toHaveAttribute("aria-pressed", "false");
  await expect(themeButton(page, /^Tema terang$/)).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Diri Anda berarti.");
  expect(await cookies(page)).not.toHaveProperty("wb-locale");
});

test("language and theme switch independently and persist across reload and navigation", async ({ page }) => {
  await page.goto("/?view=landing");
  const lightBackground = await background(page);
  await langButton(page, "English").click();
  await expect(html(page)).toHaveAttribute("lang", "en");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("You matter.");
  await expect(html(page)).toHaveAttribute("data-theme", "light");
  await themeButton(page, /^Dark theme$/).click();
  await expect(html(page)).toHaveAttribute("data-theme", "dark");
  await expect(html(page)).toHaveAttribute("lang", "en");
  expect(await background(page)).not.toBe(lightBackground);
  const saved = await cookies(page);
  expect(saved["wb-locale"]).toMatchObject({ value: "en", sameSite: "Lax", httpOnly: false, path: "/" });
  expect(saved["wb-theme"]).toMatchObject({ value: "dark", sameSite: "Lax", httpOnly: false, path: "/" });
  expect(saved["wb-locale"].expires).toBeGreaterThan(Date.now() / 1000 + 300 * 86400);

  await page.reload();
  await expect(html(page)).toHaveAttribute("lang", "en");
  await expect(html(page)).toHaveAttribute("data-theme", "dark");
  await expect(langButton(page, "English")).toHaveAttribute("aria-pressed", "true");

  await page.goto("/?view=help");
  await expect(html(page)).toHaveAttribute("lang", "en");
  await expect(html(page)).toHaveAttribute("data-theme", "dark");
  await page.goto("/?view=dashboard");
  await expect(page.getByRole("navigation").first()).toBeVisible();
  await expect(html(page)).toHaveAttribute("lang", "en");

  await langButton(page, "Bahasa Indonesia").click();
  await expect(html(page)).toHaveAttribute("lang", "id");
  await expect(html(page)).toHaveAttribute("data-theme", "dark");
  await themeButton(page, /^Tema terang$/).click();
  await expect(html(page)).toHaveAttribute("data-theme", "light");
  expect((await cookies(page))["wb-theme"].value).toBe("light");
});

test("invalid or tampered preference cookies fall back to the defaults", async ({ page }) => {
  await setPreferences(page, "fr", "purple");
  await page.goto("/?view=landing");
  await expect(html(page)).toHaveAttribute("lang", "id");
  await expect(html(page)).toHaveAttribute("data-theme", "light");
  await setPreferences(page, "EN", "Dark");
  await page.reload();
  await expect(html(page)).toHaveAttribute("lang", "id");
  await expect(html(page)).toHaveAttribute("data-theme", "light");
});

test("controls are keyboard operable and expose labelled groups", async ({ page }) => {
  await page.goto("/?view=landing");
  await expect(page.getByRole("group", { name: "Bahasa" }).first()).toBeVisible();
  await expect(page.getByRole("group", { name: "Tema" }).first()).toBeVisible();
  await langButton(page, "English").focus();
  await page.keyboard.press("Enter");
  await expect(html(page)).toHaveAttribute("lang", "en");
  await themeButton(page, /^Dark theme$/).focus();
  await page.keyboard.press("Space");
  await expect(html(page)).toHaveAttribute("data-theme", "dark");
});

// ---------- In-progress workflows survive a language switch ----------

test("questionnaire answers stay selected and no assessment request is sent when switching language", async ({ page }) => {
  const writes: string[] = [];
  page.on("request", request => { if (request.method() !== "GET") writes.push(`${request.method()} ${new URL(request.url()).pathname}`); });
  await page.route("**/answers", route => route.fulfill({ json: ok({ saved: 1, revision: 1 }) }));
  await page.goto("/?view=questionnaire");
  await page.getByRole("button", { name: "Mulai DASS-21" }).click();
  const itemText = "Pernyataan sintetis 1 untuk menguji tampilan.";
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(itemText);
  await page.getByRole("radio").nth(2).check();
  await expect(page.getByRole("status")).toContainText("Jawaban tersimpan");
  expect(writes).toHaveLength(1);
  expect(writes[0]).toMatch(/^PUT .*\/answers$/);
  const before = writes.length;

  await langButton(page, "English").click();
  await expect(html(page)).toHaveAttribute("lang", "en");
  await expect(page.getByRole("radio").nth(2)).toBeChecked();
  await expect(page.getByText("shown in their approved Indonesian version").first()).toBeVisible();
  // Published item wording and option labels are not translated.
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(itemText);
  await expect(page.getByRole("radio", { name: "2 Opsi uji sintetis 2" })).toBeChecked();
  await expect(page.locator("[lang=id]").first()).toBeVisible();
  await themeButton(page, /^Dark theme$/).click();
  await expect(page.getByRole("radio").nth(2)).toBeChecked();
  expect(writes.length).toBe(before);
  await mkdir(shots, { recursive: true });
  await page.screenshot({ path: `${shots}/questionnaire-en-dark-desktop.png`, fullPage: true });
});

test("psychologist profile edits survive a language and theme switch", async ({ page }) => {
  const writes: string[] = [];
  page.on("request", request => { if (request.method() !== "GET") writes.push(request.url()); });
  await page.goto("/?view=psychologist-profile&state=partial");
  const field = page.getByRole("textbox", { name: "Kualifikasi", exact: true });
  await field.fill("Kualifikasi sintetis belum disimpan");
  await langButton(page, "English").click();
  await expect(html(page)).toHaveAttribute("lang", "en");
  await expect(page.getByRole("textbox", { name: "Qualification", exact: true })).toHaveValue("Kualifikasi sintetis belum disimpan");
  await themeButton(page, /^Dark theme$/).click();
  await expect(page.getByRole("textbox", { name: "Qualification", exact: true })).toHaveValue("Kualifikasi sintetis belum disimpan");
  await expect(page.getByRole("button", { name: "Save profile" })).toBeVisible();
  expect(writes).toEqual([]);
});

test("booking selection and consent tick survive a language switch without booking", async ({ page }) => {
  const writes: string[] = [];
  page.on("request", request => { if (request.method() !== "GET") writes.push(request.url()); });
  await page.route("**/api/psychologists/*/availability?*", route => route.fulfill({ json: ok([
    { availabilityId: "morning-slot", date: "2030-01-01", sessionType: "MORNING", startTime: "09:00", endTime: "11:00", status: "AVAILABLE" },
  ]) }));
  await page.route("**/api/appointments/booking-context", route => route.fulfill({ json: ok({ latestAssessment: { assessmentSessionId: "00000000-0000-4000-8000-000000000903", completedAt: "2029-12-01T03:00:00Z", reportId: "00000000-0000-4000-8000-000000000904", reportStatus: "GENERATED" }, canBook: true }) }));
  await page.goto("/?view=availability&today=2030-01-01");
  await page.getByRole("button", { name: "Pilih sesi", exact: true }).first().click();
  await page.getByRole("checkbox").check();
  await langButton(page, "English").click();
  await expect(html(page)).toHaveAttribute("lang", "en");
  await expect(page.getByRole("checkbox")).toBeChecked();
  await expect(page.getByText("09:00–11:00 WIB").first()).toBeVisible();
  expect(writes).toEqual([]);
});

test("chat draft is kept when the language and theme change", async ({ page }) => {
  const row = { appointmentId: "00000000-0000-4000-8000-000000000991", appointmentStatus: "IN_PROGRESS", counterpartName: "Nama sintetis",
    scheduledStartAt: "2030-01-01T02:00:00Z", scheduledEndAt: "2030-01-01T04:00:00Z", sessionStatus: "IN_PROGRESS", effectiveStatus: "IN_PROGRESS",
    participantCheckedInAt: "2030-01-01T02:00:00Z", psychologistCheckedInAt: "2030-01-01T02:00:00Z", startedAt: "2030-01-01T02:00:00Z", endedAt: null, endedBy: null, endReason: null, history: false,
    actions: { checkIn: { allowed: false, code: "DISABLED", reason: "Sudah tercatat." }, start: { allowed: false, code: "DISABLED", reason: "Sudah tercatat." }, end: { allowed: true, code: null, reason: null } } };
  const posts: string[] = [];
  await page.route("**/api/consultations", route => route.fulfill({ json: ok({ items: [row], serverNow: "2030-01-01T02:00:00.000Z", policyNotice: "Pengujian sintetis." }) }));
  await page.route("**/api/consultations/*/messages*", route => {
    if (route.request().method() === "POST") { posts.push(route.request().url()); return route.abort(); }
    return route.fulfill({ json: ok({ items: [], nextCursor: null, latestCursor: "latest", canSend: true, serverNow: "2030-01-01T02:00:00.000Z", scheduledEndAt: "2030-01-01T04:00:00.000Z" }) });
  });
  await page.goto("/?view=consultations&role=participant");
  await page.getByRole("button", { name: "Buka chat konsultasi" }).first().click();
  await page.getByRole("textbox", { name: "Pesan konsultasi" }).fill("Draf sintetis yang belum dikirim");
  await langButton(page, "English").click();
  await expect(page.getByRole("textbox", { name: "Consultation message" })).toHaveValue("Draf sintetis yang belum dikirim");
  await themeButton(page, /^Dark theme$/).click();
  await expect(page.getByRole("textbox", { name: "Consultation message" })).toHaveValue("Draf sintetis yang belum dikirim");
  // The counterpart's name is user data and is not translated.
  await expect(page.getByText("Nama sintetis").first()).toBeVisible();
  expect(posts).toEqual([]);
});

// ---------- Localized errors and admin ----------

test("messages already on screen follow a later language switch", async ({ page }) => {
  await page.route("**/api/auth/login", route => route.fulfill({ status: 401, json: { success: false, error: { code: "INVALID_CREDENTIALS", message: "Email atau password tidak valid." } } }));
  await setPreferences(page, "en", "light");
  await page.goto("/?view=login");
  await page.getByLabel(/email/i).first().fill("sintetis@example.test");
  await page.locator("#password").fill("bukan-kata-sandi");
  await page.locator("#password").press("Enter");
  await expect(page.locator("#login-error")).toHaveText("The email or password isn't correct.");
  await langButton(page, "Bahasa Indonesia").click();
  await expect(page.locator("#login-error")).toHaveText("Email atau password tidak valid.");
  await langButton(page, "English").click();
  await expect(page.locator("#login-error")).toHaveText("The email or password isn't correct.");
});

test("consultation send failure, reasons and notices are localized without raw server text", async ({ page }) => {
  const row = { appointmentId: "00000000-0000-4000-8000-000000000992", appointmentStatus: "IN_PROGRESS", counterpartName: "Nama sintetis",
    scheduledStartAt: "2030-01-01T02:00:00Z", scheduledEndAt: "2030-01-01T04:00:00Z", sessionStatus: "IN_PROGRESS", effectiveStatus: "IN_PROGRESS",
    participantCheckedInAt: "2030-01-01T02:00:00Z", psychologistCheckedInAt: "2030-01-01T02:00:00Z", startedAt: "2030-01-01T02:00:00Z", endedAt: null, endedBy: null, endReason: null, history: false,
    actions: { checkIn: { allowed: false, code: "UNMAPPED_SYNTHETIC_CODE", reason: "Alasan server mentah." }, start: { allowed: false, code: null, reason: "Alasan server mentah." }, end: { allowed: true, code: null, reason: null } } };
  await page.route("**/api/consultations", route => route.fulfill({ json: ok({ items: [row], serverNow: "2030-01-01T02:00:00.000Z", policyNotice: "Pemberitahuan institusi sintetis." }) }));
  await page.route("**/api/consultations/*/messages*", route => route.request().method() === "POST" ? route.abort()
    : route.fulfill({ json: ok({ items: [], nextCursor: null, latestCursor: "latest", canSend: true, serverNow: "2030-01-01T02:00:00.000Z", scheduledEndAt: "2030-01-01T04:00:00.000Z" }) }));
  await setPreferences(page, "en", "light");
  await page.goto("/?view=consultations&role=participant");
  // Unmapped or missing reason codes never surface the Indonesian server sentence in English.
  await expect(page.getByText("Alasan server mentah.")).toHaveCount(0);
  await expect(page.getByText("The consultation can't be started for this appointment yet.").first()).toBeVisible();
  // An unknown institutional notice is shown as given, marked as Indonesian, instead of being relabelled.
  await expect(page.locator('[lang="id"]', { hasText: "Pemberitahuan institusi sintetis." })).toBeVisible();
  await page.getByRole("button", { name: "Open consultation chat" }).first().click();
  await page.getByRole("textbox", { name: "Consultation message" }).fill("Pesan sintetis");
  await page.locator("form button[type=submit]").first().click();
  await expect(page.getByText(/Sending couldn't be confirmed\. Try resending the same message\./)).toBeVisible();
  await langButton(page, "Bahasa Indonesia").click();
  await expect(page.getByText(/Pengiriman belum dapat dikonfirmasi\. Coba kirim ulang pesan yang sama\./)).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Pesan konsultasi" })).toHaveValue("Pesan sintetis");
});

test("English never shows raw backend text and maps stable error codes", async ({ page }) => {
  await page.route("**/api/admin/periods?*", route => route.fulfill({ json: ok({ items: [], nextCursor: null, activePeriod: null, canCreate: false }) }));
  await page.route("**/api/admin/overview?*", route => route.fulfill({ status: 409, json: { success: false, error: { code: "ADMIN_STATE_CONFLICT", message: "Pesan server mentah" } } }));
  await setPreferences(page, "en", "light");
  await page.goto("/?view=admin-full");
  await expect(page.getByRole("alert").first()).toHaveText("The status changed after the page loaded. Reload before trying again.");
  await expect(page.getByText("Pesan server mentah")).toHaveCount(0);
  await langButton(page, "Bahasa Indonesia").click();
  await expect(page.getByRole("alert").first()).toHaveText("Pesan server mentah");
});

test("admin console localizes tabs and labels but keeps stored audit values verbatim", async ({ page }) => {
  await page.route("**/api/admin/audit-logs?*", route => route.fulfill({ json: ok({ items: [{ id: "00000000-0000-4000-8000-000000000a01", createdAt: "2030-01-02T03:04:00Z", action: "PERIOD_ACTIVATED", actorUserId: "00000000-0000-4000-8000-000000000a02", targetType: "AcademicPeriod", targetId: "00000000-0000-4000-8000-000000000a03", previousValue: { status: "INACTIVE" }, newValue: { status: "ACTIVE" }, reason: "Alasan sintetis", outcome: "SUCCESS" }], nextCursor: null }) }));
  await page.route("**/api/admin/overview?*", route => route.fulfill({ json: ok({ totalParticipants: null, students: null, lecturers: null, activeParticipants: 0, activePsychologists: 0, assessmentsStarted: 0, assessmentsCompleted: 0, activePeriod: null, appointments: [], consultations: [], availability: [] }) }));
  await page.route("**/api/admin/periods?*", route => route.fulfill({ json: ok({ items: [], nextCursor: null, activePeriod: null, canCreate: false }) }));
  await setPreferences(page, "en", "dark");
  await page.goto("/?view=admin-full");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("WellBeing Hub operations");
  await page.getByRole("button", { name: "Administrative audit" }).click();
  const table = page.getByRole("table", { name: "Administrative events" });
  await expect(table).toContainText("PERIOD_ACTIVATED");
  await expect(table).toContainText("Alasan sintetis");
  await expect(table).toContainText('{"status":"INACTIVE"} to {"status":"ACTIVE"}');
  await expect(table).toContainText("2 Jan 2030");
});

// ---------- Four combinations across viewports and roles ----------

const views = [
  ["landing", "/?view=landing"], ["login", "/?view=login"], ["register", "/?view=register"], ["help", "/?view=help"],
  ["participant-dashboard", "/?view=dashboard&state=populated"], ["questionnaire", "/?view=questionnaire&state=saved"], ["results", "/?view=results"],
  ["psychologist-dashboard", "/?view=psychologist-dashboard"], ["psychologist-profile", "/?view=psychologist-profile&state=complete"],
  ["admin", "/?view=admin-full"],
] as const;

for (const [locale, theme] of combos) {
  test(`all roles render without overflow in ${locale}/${theme} on desktop, tablet and mobile`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.route("**/api/admin/**", route => route.fulfill({ status: 503, json: { success: false, error: { code: "ADMIN_UNAVAILABLE", message: "Data operasional belum dapat dimuat." } } }));
    await page.route("**/api/**", route => route.request().url().includes("/api/admin/") ? route.fallback() : route.fulfill({ status: 503, json: { success: false } }));
    await setPreferences(page, locale, theme);
    await mkdir(shots, { recursive: true });
    for (const [size, viewport] of Object.entries(viewports)) {
      await page.setViewportSize(viewport);
      for (const [name, url] of views) {
        await page.goto(url);
        await expect(html(page)).toHaveAttribute("lang", locale);
        await expect(html(page)).toHaveAttribute("data-theme", theme);
        await expect(page.locator("[data-preference-controls]").first()).toBeVisible();
        expect(await noHorizontalScroll(page), `${name} ${size} overflows`).toBe(true);
        if (size === "mobile" || name === "landing" || name === "participant-dashboard" || name === "psychologist-dashboard" || name === "admin")
          await page.screenshot({ path: `${shots}/${name}-${locale}-${theme}-${size}.png`, fullPage: true });
      }
    }
  });
}

test("reduced motion is respected while switching theme", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/?view=dashboard&state=populated");
  await themeButton(page, /^Tema gelap$/).click();
  const durations = await page.evaluate(() => [...document.querySelectorAll("button, a")].slice(0, 30).map(element => getComputedStyle(element).transitionDuration));
  expect(durations.every(value => value.split(",").every(part => parseFloat(part) <= 0.01))).toBe(true);
});
