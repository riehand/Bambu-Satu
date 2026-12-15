import { expect, test } from "@playwright/test";

const ok = (data: unknown) => ({ success: true, data });
const next = { name: "Simpan & lanjut", exact: true };
test.beforeEach(async ({ page }) => {
  await page.route("**/*", route => new URL(route.request().url()).hostname === "127.0.0.1" ? route.continue() : route.abort());
});

test("save and continue joins autosave, announces pending, prevents duplicates and advances once", async ({ page }) => {
  let release!: () => void, calls = 0;
  const gate = new Promise<void>(resolve => { release = resolve; });
  await page.route("**/answers", async route => {
    calls++; expect(route.request().postDataJSON().expectedRevision).toBe(0);
    await gate; await route.fulfill({ json: ok({ saved: 1, revision: 1 }) });
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/?view=questionnaire"); await page.getByRole("button", { name: "Mulai DASS-21" }).click();
  await page.getByRole("radio").nth(1).check();
  await page.getByRole("button", next).click();
  const pending = page.getByRole("button", { name: "Menyimpan jawaban...", exact: true });
  await expect(pending).toBeDisabled(); await expect(pending).toHaveAttribute("aria-busy", "true");
  await pending.evaluate(button => { (button as HTMLButtonElement).click(); (button as HTMLButtonElement).click(); });
  await expect(page.getByRole("radio").nth(1)).toBeChecked();
  await expect(page.getByRole("progressbar")).toHaveAttribute("value", "0");
  await page.screenshot({ path: "test-results/phase9-saving-mobile.png", fullPage: true });
  release();
  await expect(page.locator(".wb-progress-labels")).toContainText("Pertanyaan 2 dari 21");
  await expect(page.getByRole("progressbar")).toHaveAttribute("value", "1");
  await expect(page.getByRole("status")).toContainText("Jawaban tersimpan");
  await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
  expect(calls).toBe(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("failed save never advances and continue retries the retained choice at the same revision", async ({ page }) => {
  let calls = 0;
  await page.route("**/answers", route => {
    calls++; expect(route.request().postDataJSON().expectedRevision).toBe(0);
    return route.fulfill(calls === 1 ? { status: 503, json: { error: { message: "Connexion synthétique indisponible" } } } : { json: ok({ saved: 1, revision: 1 }) });
  });
  await page.goto("/?view=questionnaire"); await page.getByRole("button", { name: "Mulai DASS-21" }).click(); await page.getByRole("radio").nth(2).check();
  await expect(page.getByRole("status")).toContainText("belum tersimpan");
  await expect(page.getByRole("radio").nth(2)).toBeChecked();
  await expect(page.locator(".wb-progress-labels")).toContainText("Pertanyaan 1 dari 21");
  await page.getByRole("button", next).click();
  await expect(page.locator(".wb-progress-labels")).toContainText("Pertanyaan 2 dari 21");
  expect(calls).toBe(2);
  await page.getByRole("button", { name: "Sebelumnya" }).click();
  await expect(page.getByRole("radio").nth(2)).toBeChecked();
});

for (const action of ["previous", "exit"] as const) {
  test(`${action} waits for persistence without duplicating the autosave`, async ({ page }) => {
    let release!: () => void, calls = 0;
    const gate = new Promise<void>(resolve => { release = resolve; });
    await page.route("**/answers", async route => { calls++; await gate; await route.fulfill({ json: ok({ saved: 1, revision: 1 }) }); });
    await page.goto("/?view=questionnaire&state=saved");
    await page.getByRole("radio").first().check();
    await page.getByRole("button", { name: action === "previous" ? "Sebelumnya" : "Simpan & lanjut nanti", exact: true }).click();
    await expect(page.getByRole("button", { name: action === "previous" ? "Menyimpan jawaban..." : "Menyimpan progres...", exact: true })).toBeDisabled();
    await expect(page.locator(".wb-progress-labels")).toContainText("Pertanyaan 2 dari 21");
    release();
    if (action === "exit") await expect(page).toHaveURL(/\/participant\/dashboard$/);
    else await expect(page.locator(".wb-progress-labels")).toContainText("Pertanyaan 1 dari 21");
    expect(calls).toBe(1);
  });
}

test("reload warns about unsaved answers and failed exit stays on the question", async ({ page }) => {
  await page.route("**/answers", route => route.fulfill({ status: 503, json: { error: { message: "Layanan uji gagal" } } }));
  await page.goto("/?view=questionnaire"); await page.getByRole("button", { name: "Mulai DASS-21" }).click(); await page.getByRole("radio").first().check();
  await expect(page.getByRole("status")).toContainText("belum tersimpan");
  const warning = page.waitForEvent("dialog");
  await page.evaluate(() => { setTimeout(() => window.location.reload(), 0); });
  const dialog = await warning;
  expect(dialog.type()).toBe("beforeunload"); await dialog.dismiss();
  await page.getByRole("button", { name: "Simpan & lanjut nanti" }).click();
  await expect(page.getByRole("alert")).toContainText("Layanan uji gagal");
  await expect(page.getByRole("radio").first()).toBeChecked();
  await expect(page).toHaveURL(/view=questionnaire/);
});

test("HTTP 200 without completed acknowledgement does not claim submission success", async ({ page }) => {
  await page.route("**/submit", route => route.fulfill({ json: { success: true, data: {} } }));
  await page.goto("/?view=questionnaire&state=review");
  await page.getByRole("button", { name: "Kirim & lihat hasil" }).click();
  await page.getByRole("button", { name: "Ya, kirim asesmen" }).click();
  await expect(page.getByRole("alert")).toContainText("belum dapat dikonfirmasi");
  await expect(page).toHaveURL(/view=questionnaire/);
  await expect(page.getByRole("button", { name: "Kirim & lihat hasil" })).toBeEnabled();
});

test("pending final submission disables repeated confirmation and navigates only after completion", async ({ page }) => {
  let release!: () => void, calls = 0;
  const gate = new Promise<void>(resolve => { release = resolve; });
  await page.route("**/submit", async route => { calls++; await gate; await route.fulfill({ json: ok({ status: "COMPLETED" }) }); });
  await page.goto("/?view=questionnaire&state=review");
  await page.getByRole("button", { name: "Kirim & lihat hasil" }).click();
  await page.getByRole("button", { name: "Ya, kirim asesmen" }).click();
  const pending = page.getByRole("button", { name: "Mengirim...", exact: true });
  await expect(pending).toHaveAttribute("aria-busy", "true"); await expect(pending).toBeDisabled();
  await pending.evaluate(button => (button as HTMLButtonElement).click());
  await expect(page.getByRole("button", { name: "Periksa lagi" })).toBeDisabled();
  await expect(page).toHaveURL(/view=questionnaire/);
  release(); await expect(page).toHaveURL(/\/results$/); expect(calls).toBe(1);
});

test("start rejects a malformed acknowledgement and never navigates to an undefined session", async ({ page }) => {
  let calls = 0;
  await page.route("**/api/assessment/sessions", route => { calls++; return route.fulfill({ json: ok({}) }); });
  await page.goto("/?view=introduction"); await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Mulai asesmen" }).click();
  await expect(page.getByRole("alert")).toContainText("belum dapat dikonfirmasi");
  await expect(page).toHaveURL(/view=introduction/); expect(calls).toBe(1);
});

test("deterministic back links survive direct entry and refresh without external return destinations", async ({ page }) => {
  await page.goto("/?view=back-navigation&returnTo=https://invalid.example"); await page.reload();
  const links = [
    ["Kembali ke beranda", "/"], ["Kembali ke login", "/auth/login"],
    ["Kembali ke dashboard", "/participant/dashboard"], ["Kembali ke riwayat asesmen", "/participant/history"],
    ["Kembali ke direktori", "/participant/psychologists"], ["Kembali ke ringkasan", "/psychologist/dashboard#overview"],
  ];
  for (const [name, href] of links) await expect(page.getByRole("link", { name, exact: true })).toHaveAttribute("href", href);
  const back = page.getByRole("link", { name: "Kembali ke direktori", exact: true });
  await back.focus(); await page.keyboard.press("Enter"); await expect(page).toHaveURL(/\/participant\/psychologists$/);
});

test("completed results return to history without opening an editor", async ({ page }) => {
  await page.goto("/?view=results");
  await page.getByRole("link", { name: "Kembali ke riwayat asesmen" }).click();
  await expect(page).toHaveURL(/\/participant\/history$/);
});

test("appointment refresh is single-flight, fails visibly and recovers without false empty data", async ({ page }) => {
  let calls = 0, release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  await page.route("**/api/consents", route => route.fulfill({ json: ok([]) }));
  await page.route("**/api/appointments", async route => {
    calls++;
    if (calls === 2) { await gate; return route.fulfill({ status: 503, json: { success: false } }); }
    return route.fulfill({ json: ok([]) });
  });
  await page.goto("/?view=appointments");
  await page.getByRole("button", { name: "Muat ulang janji", exact: true }).click();
  const pending = page.getByRole("button", { name: "Memuat ulang janji..." });
  await expect(pending).toBeDisabled(); await pending.evaluate(button => (button as HTMLButtonElement).click());
  release(); await expect(page.getByRole("alert")).toContainText("belum dapat dimuat");
  await expect(page.getByText("Tidak ada janji pada filter ini.")).toHaveCount(0);
  expect(calls).toBe(2);
  await page.getByRole("button", { name: "Muat ulang janji", exact: true }).click();
  await expect(page.getByText("Tidak ada janji pada filter ini.")).toBeVisible(); expect(calls).toBe(3);
});
