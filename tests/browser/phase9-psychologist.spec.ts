import { expect, test, type Page } from "@playwright/test";
import { mkdir } from "node:fs/promises";

// Phase 9 Sprint 3 (P9-05). Vite harness with synthetic fixtures and mocked API
// responses only: no database, no hosted Supabase, no real psychologist data.
const ok = (data: unknown) => ({ success: true, data });
const DIR = "/participant/psychologists";
const firstId = "00000000-0000-4000-8000-000000001000";
const shots = "test-results/phase9-sprint3";
const complete = { professionalTitle: "Psikolog", qualification: "Psikolog Klinis (fixture)", education: "Pendidikan fixture sintetis", shortBio: "Ringkasan baru fixture.", areasOfFocus: ["Stres", "Kecemasan"], consultationMethod: "Daring (fixture)", consultationLocation: "Lokasi umum fixture", languages: ["Indonesia"] };

test.beforeEach(async ({ page }) => {
  await page.route("**/*", route => new URL(route.request().url()).hostname === "127.0.0.1" ? route.continue() : route.abort());
});
const backLink = (page: Page) => page.getByRole("link", { name: "Kembali ke direktori", exact: true });
const field = (page: Page, label: string) => page.getByRole("textbox", { name: label, exact: true });
const saveButton = (page: Page) => page.locator(".ph-form-footer button[type=submit]");

// ---------- Directory: state restoration ----------

test("search filters and page survive directory -> detail -> refresh -> back", async ({ page }) => {
  const availability: string[] = [];
  await page.route("**/api/psychologists/*/availability?*", route => { availability.push(new URL(route.request().url()).pathname); return route.fulfill({ json: ok([]) }); });
  await page.route("**/api/appointments/booking-context", route => route.fulfill({ status: 503, json: { success: false } }));
  await page.goto(`${DIR}?focus=Stres&page=2`);
  await expect(page.getByRole("status").filter({ hasText: "profil sesuai filter" })).toContainText("23 profil sesuai filter");
  await expect(page.getByText("Halaman 2 dari 2")).toBeVisible();
  const card = page.locator(".wb-psychologist-card").first();
  const name = await card.getByRole("heading").textContent();
  await card.getByRole("link", { name: /Lihat profil dan jadwal/ }).click();
  await expect(page).toHaveURL(/\/participant\/psychologists\/[0-9a-f-]+\?focus=Stres&page=2$/);
  await expect(page.getByRole("heading", { level: 1, name: name! })).toBeVisible();
  await page.reload();
  await expect(backLink(page)).toHaveAttribute("href", `${DIR}?focus=Stres&page=2`);
  const detailId = new URL(page.url()).pathname.split("/").at(-1);
  expect(availability.every(path => path === `/api/psychologists/${detailId}/availability`)).toBe(true);
  expect(availability.length).toBeGreaterThan(0);
  await backLink(page).click();
  await expect(page).toHaveURL(`${DIR}?focus=Stres&page=2`);
  await expect(page.getByRole("textbox", { name: "Area fokus" })).toHaveValue("Stres");
  await expect(page.getByText("Halaman 2 dari 2")).toBeVisible();
});

test("the search form keeps focus and language through the detail round trip", async ({ page }) => {
  await page.route("**/api/**", route => route.fulfill({ status: 503, json: { success: false } }));
  await page.goto(DIR);
  await page.getByRole("textbox", { name: "Area fokus" }).fill("Stres");
  await page.getByRole("textbox", { name: "Bahasa layanan" }).fill("Inggris");
  await page.getByRole("button", { name: "Cari psikolog" }).click();
  await expect(page).toHaveURL(/focus=Stres&language=Inggris$/);
  await expect(page.locator(".wb-psychologist-card")).toHaveCount(12);
  await page.locator(".wb-psychologist-card").nth(3).getByRole("link").click();
  await backLink(page).click();
  await expect(page.getByRole("textbox", { name: "Area fokus" })).toHaveValue("Stres");
  await expect(page.getByRole("textbox", { name: "Bahasa layanan" })).toHaveValue("Inggris");
  await expect(page.locator(".wb-psychologist-card")).toHaveCount(12);
});

test("direct entry to a detail page without directory state falls back to the plain directory", async ({ page }) => {
  await page.route("**/api/**", route => route.fulfill({ status: 503, json: { success: false } }));
  await page.goto(`${DIR}/${firstId}`);
  await expect(backLink(page)).toHaveAttribute("href", DIR);
});

test("invalid and foreign query parameters are normalised and never become a return URL", async ({ page }) => {
  await page.route("**/api/**", route => route.fulfill({ status: 503, json: { success: false } }));
  await page.goto(`${DIR}/${firstId}?page=abc&focus=%20%20&returnTo=https://evil.example&next=//evil.example`);
  await expect(backLink(page)).toHaveAttribute("href", DIR);
  await page.goto(`${DIR}/${firstId}?page=-3&language=${"x".repeat(80)}&returnTo=/admin`);
  await expect(backLink(page)).toHaveAttribute("href", `${DIR}?language=${"x".repeat(50)}`);
  await page.goto(`${DIR}?page=0&returnTo=https://evil.example`);
  await expect(page.getByText("45 psikolog aktif")).toBeVisible();
  await expect(page.getByText("Halaman 1 dari 3")).toBeVisible();
  for (const href of await page.locator("main a[href]").evaluateAll(links => links.map(link => link.getAttribute("href") ?? "")))
    expect(href.startsWith("/") && !href.startsWith("//") && !href.includes("evil")).toBe(true);
});

test("an unavailable directory is distinct from an empty search result", async ({ page }) => {
  await page.goto(`${DIR}?fixture=unavailable`);
  await expect(page.getByRole("heading", { name: "Direktori psikolog belum tersedia" })).toBeVisible();
  await expect(page.getByText("Tidak ada profil yang ditampilkan")).toHaveCount(0);
  await page.goto(`${DIR}?focus=Tidak%20ada`);
  await expect(page.getByText("Tidak ada profil yang ditampilkan")).toBeVisible();
  await expect(page.getByText("0 profil sesuai filter")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Direktori psikolog belum tersedia" })).toHaveCount(0);
  await page.goto(`${DIR}/${firstId}?focus=Stres&fixture=unavailable`);
  await expect(page.getByRole("heading", { name: "Profil psikolog belum tersedia" })).toBeVisible();
  await expect(backLink(page)).toHaveAttribute("href", `${DIR}?focus=Stres`);
});

test("directory and detail show only professional profile fields", async ({ page }) => {
  await page.route("**/api/**", route => route.fulfill({ status: 503, json: { success: false } }));
  await page.goto(`${DIR}/${firstId}`);
  const text = await page.locator("main").innerText();
  expect(text).not.toMatch(/@|email|telepon|NIM|NIP|skor|asesmen peserta/i);
  await expect(page.getByText("Pendidikan fixture sintetis")).toBeVisible();
});

// ---------- Dedicated profile page and navigation ----------

test("psychologist navigation has Profil saya with an active state; the dashboard no longer embeds the editor", async ({ page }) => {
  await page.route("**/api/**", route => route.fulfill({ status: 503, json: { success: false } }));
  await page.goto("/?view=psychologist-dashboard");
  const nav = page.getByRole("navigation", { name: "Navigasi psikolog" });
  await expect(nav.getByRole("link", { name: "Profil saya" })).toHaveAttribute("href", "/psychologist/profile");
  await expect(nav.getByRole("link", { name: "Ringkasan" })).toHaveAttribute("aria-current", "page");
  await expect(nav.getByRole("link", { name: "Ketersediaan" })).toHaveAttribute("href", "/psychologist/dashboard#availability");
  await expect(page.locator("form.ph-profile-form")).toHaveCount(0);
  await expect(page.getByLabel("Kualifikasi")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Buka Profil saya" })).toHaveAttribute("href", "/psychologist/profile");
  await page.goto("/?view=psychologist-profile");
  await expect(nav.getByRole("link", { name: "Profil saya" })).toHaveAttribute("aria-current", "page");
  await expect(nav.getByRole("link", { name: "Ringkasan" })).not.toHaveAttribute("aria-current", /.*/);
  await expect(page.getByText("Ruang psikolog / Profil saya")).toBeVisible();
  await expect(page.locator("form.ph-profile-form")).toHaveCount(1);
  await expect(page.getByRole("link", { name: "Kembali ke ringkasan" })).toHaveAttribute("href", "/psychologist/dashboard#overview");
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: "Profil saya" })).toBeVisible();
});

test("loaded profile shows saved state, completeness and no private account fields", async ({ page }) => {
  await page.goto("/?view=psychologist-profile&state=partial");
  await expect(page.locator(".ph-profile-state")).toHaveText("Semua perubahan tersimpan.");
  await expect(page.locator(".ph-profile-completeness")).toContainText("4 dari 8 informasi terisi");
  await expect(saveButton(page)).toBeDisabled();
  await expect(field(page, "Tentang saya")).toHaveValue("Ringkasan profil fixture sintetis.");
  await expect(page.locator(".ph-account")).toContainText("Psikolog Uji Sintetis");
  expect(await page.locator("main").innerText()).not.toMatch(/@|\+62|NIP/);
});

test("an empty profile explains that every field is optional", async ({ page }) => {
  await page.goto("/?view=psychologist-profile&state=empty");
  await expect(page.getByText("Profil profesional Anda belum diisi")).toBeVisible();
  await expect(page.locator(".ph-profile-completeness")).toContainText("0 dari 8");
  await expect(page.locator(".ph-profile-state")).toHaveText("Belum ada informasi yang disimpan.");
});

test("a temporarily unavailable profile never shows an empty editor", async ({ page }) => {
  await page.goto("/?view=psychologist-profile&state=unavailable");
  await expect(page.getByRole("heading", { name: "Profil profesional belum dapat dimuat" })).toBeVisible();
  await expect(page.locator("form.ph-profile-form")).toHaveCount(0);
});

test("unsaved edits are marked and can be discarded without a request", async ({ page }) => {
  let calls = 0; await page.route("**/api/psychologist/profile", route => { calls++; return route.abort(); });
  await page.goto("/?view=psychologist-profile&state=partial");
  await field(page, "Kualifikasi").fill("Psikolog Klinis baru");
  await expect(page.locator(".ph-profile-state")).toHaveText("Ada perubahan yang belum disimpan.");
  await expect(page.locator(".ph-field-changed")).toHaveCount(1);
  await expect(saveButton(page)).toBeEnabled();
  await page.getByRole("button", { name: "Batalkan perubahan" }).click();
  await expect(field(page, "Kualifikasi")).toHaveValue("");
  await expect(page.locator(".ph-profile-state")).toHaveText("Semua perubahan tersimpan.");
  expect(calls).toBe(0);
});

test("save waits for confirmation, blocks duplicates and persists after reload", async ({ page }) => {
  let release!: () => void, calls = 0, body: Record<string, unknown> = {};
  const gate = new Promise<void>(resolve => { release = resolve; });
  await page.route("**/api/psychologist/profile", async route => {
    calls++; body = route.request().postDataJSON();
    expect(route.request().method()).toBe("PATCH");
    await gate;
    await page.evaluate(saved => sessionStorage.setItem("synthetic-profile", JSON.stringify(saved)), body);
    await route.fulfill({ json: ok(body) });
  });
  await page.goto("/?view=psychologist-profile&state=partial");
  await field(page, "Kualifikasi").fill("Psikolog Klinis (fixture)");
  await field(page, "Area fokus").fill("Stres\n\nKecemasan  \n");
  await saveButton(page).click();
  await expect(saveButton(page)).toHaveAttribute("aria-busy", "true");
  await expect(saveButton(page)).toBeDisabled();
  await expect(field(page, "Kualifikasi")).toBeDisabled();
  await saveButton(page).evaluate(button => { (button as HTMLButtonElement).click(); (button as HTMLButtonElement).click(); });
  await page.locator("form.ph-profile-form").evaluate(form => (form as HTMLFormElement).requestSubmit());
  await expect(page.locator(".ph-profile-state")).toHaveText("Menyimpan profil…");
  await expect(page.locator(".ph-profile-state")).not.toContainText("tersimpan.");
  release();
  await expect(page.locator(".ph-profile-state")).toHaveText("Profil tersimpan. Peserta akan melihat informasi terbaru di direktori.");
  expect(calls).toBe(1);
  expect(body).toMatchObject({ qualification: "Psikolog Klinis (fixture)", areasOfFocus: ["Stres", "Kecemasan"] });
  expect(Object.keys(body).sort()).toEqual(Object.keys(complete).sort()); // no id/userId/role in the payload
  await expect(field(page, "Area fokus")).toHaveValue("Stres\nKecemasan");
  await expect(saveButton(page)).toBeDisabled();
  await page.reload();
  await expect(field(page, "Kualifikasi")).toHaveValue("Psikolog Klinis (fixture)");
  await expect(page.locator(".ph-profile-state")).toHaveText("Semua perubahan tersimpan.");
});

test("client validation marks the field, moves focus there and sends nothing", async ({ page }) => {
  let calls = 0; await page.route("**/api/psychologist/profile", route => { calls++; return route.abort(); });
  await page.goto("/?view=psychologist-profile&state=partial");
  await field(page, "Area fokus").fill(`Stres\n${"a".repeat(60)}`);
  await saveButton(page).click();
  await expect(field(page, "Area fokus")).toHaveAttribute("aria-invalid", "true");
  await expect(field(page, "Area fokus")).toBeFocused();
  await expect(page.getByText("Setiap baris maksimal 50 karakter.")).toBeVisible();
  await expect(page.getByRole("alert")).toContainText("Periksa isian yang ditandai");
  await field(page, "Bahasa layanan").fill(Array.from({ length: 21 }, (_, i) => `Bahasa ${i}`).join("\n"));
  await field(page, "Area fokus").fill("Stres");
  await saveButton(page).click();
  await expect(page.getByText("Maksimal 20 baris.")).toBeVisible();
  expect(calls).toBe(0);
});

test("a temporary failure keeps the edits and retry saves once more", async ({ page }) => {
  let calls = 0;
  await page.route("**/api/psychologist/profile", route => {
    calls++;
    return calls === 1 ? route.fulfill({ status: 503, json: { success: false, error: { code: "PSYCHOLOGIST_UNAVAILABLE", message: "Layanan psikolog belum dapat dimuat." } } })
      : route.fulfill({ json: ok({ ...complete, shortBio: "Coba lagi fixture." }) });
  });
  await page.goto("/?view=psychologist-profile&state=partial");
  await field(page, "Tentang saya").fill("Coba lagi fixture.");
  await saveButton(page).click();
  await expect(page.getByRole("alert")).toContainText("Profil belum tersimpan. Isian Anda tetap ada");
  await expect(field(page, "Tentang saya")).toHaveValue("Coba lagi fixture.");
  await expect(page.locator(".ph-profile-state")).toHaveText("Ada perubahan yang belum disimpan.");
  await page.getByRole("button", { name: "Coba simpan lagi" }).click();
  await expect(page.locator(".ph-profile-state")).toContainText("Profil tersimpan");
  expect(calls).toBe(2);
});

for (const [name, response, expected] of [
  ["HTTP 200 without a complete profile", { json: { success: true, data: { saved: true } } }, "belum dapat dikonfirmasi"],
  ["an expired session", { status: 401, json: { success: false, error: { code: "UNAUTHORIZED", message: "Akses tidak diizinkan." } } }, "Sesi Anda berakhir"],
  ["a server validation error", { status: 422, json: { success: false, error: { code: "VALIDATION_ERROR", message: "Data permintaan tidak valid." } } }, "Periksa isian"],
] as const) {
  test(`${name} never shows success`, async ({ page }) => {
    await page.route("**/api/psychologist/profile", route => route.fulfill(response));
    await page.goto("/?view=psychologist-profile&state=partial");
    await field(page, "Kualifikasi").fill("Nilai fixture");
    await saveButton(page).click();
    await expect(page.getByRole("alert")).toContainText(expected);
    await expect(page.locator(".ph-profile-state")).toHaveText("Ada perubahan yang belum disimpan.");
    await expect(field(page, "Kualifikasi")).toHaveValue("Nilai fixture");
  });
}

test("leaving with unsaved edits asks first; cancelling keeps the edits", async ({ page }) => {
  await page.goto("/?view=psychologist-profile&state=partial");
  await field(page, "Kualifikasi").fill("Belum disimpan");
  page.once("dialog", dialog => { expect(dialog.message()).toContain("belum disimpan"); void dialog.dismiss(); });
  await page.getByRole("navigation", { name: "Navigasi psikolog" }).getByRole("link", { name: "Ringkasan" }).click();
  await expect(page).toHaveURL(/view=psychologist-profile/);
  await expect(field(page, "Kualifikasi")).toHaveValue("Belum disimpan");
  const warning = page.waitForEvent("dialog");
  await page.evaluate(() => { setTimeout(() => window.location.reload(), 0); });
  const dialog = await warning; expect(dialog.type()).toBe("beforeunload"); await dialog.dismiss();
  page.once("dialog", dialog => void dialog.accept());
  await page.getByRole("link", { name: "Kembali ke ringkasan" }).click();
  await expect(page).toHaveURL(/\/psychologist\/dashboard#overview$/);
});

test("profile form is keyboard operable with visible focus", async ({ page }) => {
  await page.goto("/?view=psychologist-profile&state=complete");
  await field(page, "Gelar atau sebutan profesional").focus();
  await page.keyboard.press("Tab");
  await expect(field(page, "Kualifikasi")).toBeFocused();
  expect(await field(page, "Kualifikasi").evaluate(el => getComputedStyle(el).outlineStyle)).not.toBe("none");
  await page.keyboard.type(" baru");
  await field(page, "Lokasi konsultasi").focus();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Batalkan perubahan" })).toBeFocused();
});

for (const width of [1440, 768, 390]) {
  test(`profile, dashboard navigation and directory have no overflow at ${width}px`, async ({ page }) => {
    await page.route("**/api/**", route => route.fulfill({ status: 503, json: { success: false } }));
    await page.setViewportSize({ width, height: width === 390 ? 844 : 1024 });
    await mkdir(shots, { recursive: true });
    for (const [url, name] of [["/?view=psychologist-profile&state=partial", "profile"], ["/?view=psychologist-dashboard", "dashboard"], [`${DIR}?focus=Stres&page=2`, "directory"], [`${DIR}/${firstId}?focus=Stres&page=2`, "detail"]] as const) {
      await page.goto(url);
      await page.evaluate(() => document.fonts.ready);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} at ${width}`).toBe(true);
      if (name === "profile" || name === "dashboard") await expect(page.getByRole("navigation", { name: "Navigasi psikolog" }).getByRole("link", { name: "Profil saya" })).toBeInViewport();
      await page.screenshot({ path: `${shots}/${name}-${width}.png`, fullPage: true });
    }
  });
}
