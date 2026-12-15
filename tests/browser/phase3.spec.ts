import { expect, test, type Page } from "@playwright/test";

const date = "2030-01-01";
const psychologistId = "00000000-0000-4000-8000-000000000902";
const assessmentSessionId = "00000000-0000-4000-8000-000000000903";
const reportId = "00000000-0000-4000-8000-000000000904";
const appointmentId = "00000000-0000-4000-8000-000000000905";
const appointmentConsentId = "00000000-0000-4000-8000-000000000906";
const standaloneConsentId = "00000000-0000-4000-8000-000000000907";
const success = (data: unknown) => ({ success: true, data });

const context = success({
  latestAssessment: { assessmentSessionId, completedAt: "2029-12-01T03:00:00Z", reportId, reportStatus: "GENERATED" },
  canBook: true,
});
const appointment = {
  appointmentId, status: "CONFIRMED", scheduledStartAt: `${date}T09:00:00+07:00`, scheduledEndAt: `${date}T11:00:00+07:00`,
  psychologist: { id: psychologistId, fullName: "Psikolog Uji" }, sessionType: "MORNING", reportId, canReconsent: true,
};
const consent = (consentId: string, consentType: "APPOINTMENT_REPORT_ACCESS" | "STANDALONE_REPORT_ACCESS", appointmentRef: string | null, active: boolean, revokedAt: string | null = null) => ({
  consentId, consentType, reportId, targetUserId: psychologistId, appointmentId: appointmentRef,
  grantedAt: "2029-12-01T03:00:00Z", expiresAt: appointmentRef ? `${date}T11:00:00+07:00` : null,
  expiredAt: null, revokedAt, active,
});

async function mockAppointmentCenter(page: Page, consents: unknown[]) {
  await page.route("**/api/appointments", (route) => route.fulfill({ json: success([appointment]) }));
  await page.route("**/api/consents", (route) => route.fulfill({ json: success(consents) }));
  await page.route("**/api/appointments/booking-context", (route) => route.fulfill({ json: context }));
  await page.route("**/api/psychologists*", (route) => route.fulfill({ json: success([{ id: psychologistId, fullName: "Psikolog Uji" }]) }));
}

test("participant sees fixed Asia/Jakarta sessions and booking requires fresh unchecked consent", async ({ page }) => {
  let bookingBody: unknown;
  await page.route("**/api/psychologists/*/availability?*", (route) => route.fulfill({ json: success([
    { availabilityId: "morning-slot", date, sessionType: "MORNING", startTime: "09:00", endTime: "11:00", status: "AVAILABLE" },
    { availabilityId: "evening-slot", date, sessionType: "EVENING", startTime: "16:00", endTime: "18:00", status: "AVAILABLE" },
  ]) }));
  await page.route("**/api/appointments/booking-context", (route) => route.fulfill({ json: context }));
  await page.route("**/api/appointments", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    bookingBody = route.request().postDataJSON();
    return route.fulfill({ json: success({ appointmentId, status: "PENDING" }) });
  });

  await page.goto(`/?view=availability&today=${date}`);
  const rows = page.locator(".wb-availability-row");
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(0)).toContainText("09:00–11:00 WIB");
  await expect(rows.nth(1)).toContainText("Tidak tersedia");
  await expect(rows.nth(2)).toContainText("16:00–18:00 WIB");
  await page.getByRole("button", { name: "Pilih sesi", exact: true }).first().click();
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Kembali ke pilihan jadwal" }).click();
  await expect(page.getByRole("button", { name: "Konfirmasi pemesanan" })).toHaveCount(0);
  expect(bookingBody).toBeUndefined();
  await page.getByRole("button", { name: "Pilih sesi", exact: true }).first().click();
  const consentBox = page.getByRole("checkbox");
  await expect(consentBox).not.toBeChecked();
  const book = page.getByRole("button", { name: "Konfirmasi pemesanan" });
  await expect(book).toBeDisabled();
  await consentBox.check();
  await book.click();
  await expect(page.getByRole("status")).toContainText("Menunggu persetujuan psikolog");
  expect(bookingBody).toEqual({ psychologistId, assessmentSessionId, reportId, availabilityId: "morning-slot", reportConsent: true });
  await expect(rows.nth(0)).toContainText("Tidak tersedia");
  await expect(consentBox).toHaveCount(0);
});

test("failed booking leaves the slot visible, reports failure, and resets consent", async ({ page }) => {
  await page.route("**/api/psychologists/*/availability?*", (route) => route.fulfill({ json: success([
    { availabilityId: "morning-slot", date, sessionType: "MORNING", startTime: "09:00", endTime: "11:00", status: "AVAILABLE" },
  ]) }));
  await page.route("**/api/appointments/booking-context", (route) => route.fulfill({ json: context }));
  await page.route("**/api/appointments", (route) => route.fulfill({ status: 409, json: { success: false, error: { message: "Sesi ini baru saja dipesan." } } }));

  await page.goto(`/?view=availability&today=${date}`);
  await page.getByRole("button", { name: "Pilih sesi", exact: true }).first().click();
  const consentBox = page.getByRole("checkbox");
  await consentBox.check();
  await page.getByRole("button", { name: "Konfirmasi pemesanan" }).click();
  await expect(page.getByRole("alert")).toContainText("baru saja dipesan");
  await expect(consentBox).not.toBeChecked();
  await expect(page.getByRole("button", { name: "Konfirmasi pemesanan" })).toBeDisabled();
});

test("participant retries a failed date load without submitting a stale slot", async ({ page }) => {
  let loads = 0;
  let submissions = 0;
  const nextDate = "2030-01-02";
  await page.route("**/api/appointments/booking-context", route => route.fulfill({ json: context }));
  await page.route("**/api/psychologists/*/availability?*", route => {
    const requested = new URL(route.request().url()).searchParams.get("date");
    if (requested === nextDate && ++loads === 1) return route.fulfill({ status: 503, json: { success: false } });
    return route.fulfill({ json: success([{ availabilityId: requested === date ? "old-slot" : "new-slot", date: requested, sessionType: "MORNING", startTime: "09:00", endTime: "11:00", status: "AVAILABLE" }]) });
  });
  await page.route("**/api/appointments", route => {
    submissions++;
    expect(route.request().postDataJSON().availabilityId).toBe("new-slot");
    return route.fulfill({ json: success({ appointmentId, status: "PENDING" }) });
  });
  await page.goto(`/?view=availability&today=${date}`);
  await expect(page.getByRole("button", { name: "Muat ulang jadwal" })).toBeEnabled();
  await page.getByRole("button", { name: "Pilih sesi", exact: true }).click();
  await page.getByRole("checkbox").check();
  await page.locator('input[type="date"]').fill(nextDate);
  await expect(page.getByRole("status")).toContainText("Jadwal belum dapat dimuat");
  await expect(page.getByRole("button", { name: "Konfirmasi pemesanan" })).toHaveCount(0);
  expect(submissions).toBe(0);
  await page.getByRole("button", { name: "Muat ulang jadwal" }).click();
  await page.getByRole("button", { name: "Pilih sesi", exact: true }).click();
  await expect(page.getByRole("button", { name: "Konfirmasi pemesanan" })).toBeDisabled();
  await expect(page.getByRole("checkbox")).not.toBeChecked();
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Konfirmasi pemesanan" }).click();
  await expect(page.getByRole("status")).toContainText("Menunggu persetujuan psikolog");
  expect(submissions).toBe(1);
});

test("appointment details show server data and deny an unavailable detail", async ({ page }) => {
  await mockAppointmentCenter(page, [consent(appointmentConsentId, "APPOINTMENT_REPORT_ACCESS", appointmentId, true)]);
  let allow = false;
  await page.route(`**/api/appointments/${appointmentId}`, route => allow
    ? route.fulfill({ json: success({ ...appointment, participant: { fullName: "Peserta Uji" }, consultationSession: { status: "SCHEDULED" } }) })
    : route.fulfill({ status: 404, json: { success: false } }));
  await page.goto("/?view=appointments");
  await page.getByRole("button", { name: "Lihat detail janji" }).click();
  await expect(page.getByRole("alert")).toContainText("Detail janji belum dapat dimuat");
  await expect(page.getByRole("region", { name: "Detail janji" })).toHaveCount(0);
  allow = true;
  await page.getByRole("button", { name: "Lihat detail janji" }).click();
  // Phase 9 Sprint 4: the stored SCHEDULED status is shown through its localized label.
  await expect(page.getByRole("region", { name: "Detail janji" })).toContainText("Konsultasi: Terjadwal");
  await expect(page.getByRole("region", { name: "Detail janji" })).toContainText("09.00");
  await page.getByRole("button", { name: "Kembali ke daftar janji" }).click();
  await expect(page.getByRole("region", { name: "Detail janji" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Lihat detail janji" })).toBeFocused();
});

test("directory failure cannot hide existing appointments or prevent consent revocation", async ({ page }) => {
  await mockAppointmentCenter(page, [consent(appointmentConsentId, "APPOINTMENT_REPORT_ACCESS", appointmentId, true)]);
  await page.route("**/api/psychologists*", route => route.fulfill({ status: 503, json: { success: false } }));
  await page.route(`**/api/consents/${appointmentConsentId}/revoke`, route => route.fulfill({ json: success({ consentId: appointmentConsentId, revokedAt: "2029-12-02T00:00:00Z" }) }));
  await page.goto("/?view=appointments");
  await expect(page.locator(".wb-appointment-row")).toContainText("Dikonfirmasi");
  // Directory options are not requested by the appointments page anymore.
  await expect(page.getByText("Pilihan laporan atau psikolog belum dapat dimuat.", { exact: false })).toHaveCount(0);
  await page.getByRole("button", { name: "Cabut persetujuan laporan" }).click();
  await expect(page.locator(".wb-appointment-row")).toContainText("Akses laporan tidak aktif");
});

test("psychologist availability editor saves exactly the three fixed sessions and preserves a booked slot", async ({ page }) => {
  let updateBody: { sessions: Array<{ sessionType: string; available: boolean }> } | undefined;
  await page.route("**/api/psychologist/availability?*", (route) => route.fulfill({ json: success([
    { sessionType: "MORNING", status: "BOOKED" },
    { sessionType: "AFTERNOON", status: "UNAVAILABLE" },
    { sessionType: "EVENING", status: "AVAILABLE" },
  ]) }));
  await page.route(`**/api/psychologist/availability/${date}`, async (route) => {
    updateBody = route.request().postDataJSON();
    return route.fulfill({ json: success([
      { sessionType: "MORNING", status: "BOOKED" },
      { sessionType: "AFTERNOON", status: "AVAILABLE" },
      { sessionType: "EVENING", status: "UNAVAILABLE" },
    ]) });
  });

  await page.goto(`/?view=availability-editor&today=${date}`);
  const checks = page.locator(".ph-session-row input[type=checkbox]");
  await expect(checks).toHaveCount(3);
  await expect(checks.nth(0)).toBeDisabled();
  await checks.nth(1).check();
  await checks.nth(2).uncheck();
  await page.getByRole("button", { name: "Simpan ketersediaan" }).click();
  await expect(page.getByRole("status")).toContainText("berhasil disimpan");
  expect(updateBody).toEqual({ sessions: [
    { sessionType: "MORNING", available: false },
    { sessionType: "AFTERNOON", available: true },
    { sessionType: "EVENING", available: false },
  ] });
});

test("revoking appointment consent leaves the confirmed appointment and separate standalone grant intact", async ({ page }) => {
  await mockAppointmentCenter(page, [
    consent(appointmentConsentId, "APPOINTMENT_REPORT_ACCESS", appointmentId, true),
    consent(standaloneConsentId, "STANDALONE_REPORT_ACCESS", null, true),
  ]);
  await page.route(`**/api/consents/${appointmentConsentId}/revoke`, (route) => route.fulfill({ json: success({ consentId: appointmentConsentId, revokedAt: "2030-01-01T01:00:00Z" }) }));

  await page.goto("/?view=appointments");
  await expect(page.getByText("Status janji: Dikonfirmasi · Akses laporan aktif")).toBeVisible();
  await page.getByRole("button", { name: "Cabut persetujuan laporan" }).click();
  await expect(page.getByRole("status")).toContainText("Janji konsultasi tetap berjalan");
  await expect(page.getByText("Status janji: Dikonfirmasi · Akses laporan tidak aktif")).toBeVisible();
  await expect(page.getByText("Psikolog Uji").last()).toBeVisible();
  await page.goto("/?view=privacy");
  await expect(page.locator(".wb-consent-row").filter({ hasText: "Izin mandiri" }).getByText(`Laporan ${reportId} · Aktif`)).toBeVisible();
});

test("re-consent requires a fresh affirmative choice and sends appointment-scoped consent", async ({ page }) => {
  let reconsentBody: unknown;
  let consentReads = 0;
  await page.route("**/api/appointments", (route) => route.fulfill({ json: success([appointment]) }));
  await page.route("**/api/consents", (route) => {
    consentReads++;
    return route.fulfill({ json: success([consent(appointmentConsentId, "APPOINTMENT_REPORT_ACCESS", appointmentId, consentReads > 1, consentReads > 1 ? null : "2030-01-01T00:00:00Z")]) });
  });
  await page.route("**/api/appointments/booking-context", (route) => route.fulfill({ json: context }));
  await page.route("**/api/psychologists*", (route) => route.fulfill({ json: success([{ id: psychologistId, fullName: "Psikolog Uji" }]) }));
  await page.route(`**/api/appointments/${appointmentId}/report-consent`, async (route) => {
    reconsentBody = route.request().postDataJSON();
    return route.fulfill({ json: success({ consentId: "new-grant", consentType: "APPOINTMENT_REPORT_ACCESS", appointmentId }) });
  });

  await page.goto("/?view=appointments");
  const checkbox = page.getByRole("checkbox").first();
  const grant = page.getByRole("button", { name: "Berikan persetujuan baru" });
  await expect(checkbox).not.toBeChecked();
  await expect(grant).toBeDisabled();
  await checkbox.check();
  await grant.click();
  await expect(page.getByRole("status")).toContainText("Persetujuan laporan baru telah dicatat");
  expect(reconsentBody).toEqual({ consent: true });
  await expect(checkbox).toHaveCount(0);
});

test("standalone consent is independently selected and never substitutes for booking consent", async ({ page }) => {
  let standaloneBody: unknown;
  await mockAppointmentCenter(page, [consent(standaloneConsentId, "STANDALONE_REPORT_ACCESS", null, true)]);
  await page.route("**/api/consents/psychologist-report", async (route) => {
    standaloneBody = route.request().postDataJSON();
    return route.fulfill({ json: success({ consentId: "new-standalone", consentType: "STANDALONE_REPORT_ACCESS", appointmentId: null }) });
  });

  await page.goto("/?view=appointments");
  await expect(page.getByText("Status janji: Dikonfirmasi · Akses laporan tidak aktif")).toBeVisible();
  await page.goto("/?view=privacy");
  const checkbox = page.getByRole("checkbox");
  await expect(checkbox).not.toBeChecked();
  await page.getByLabel("Psikolog penerima").selectOption(psychologistId);
  await expect(page.getByRole("button", { name: "Berikan akses mandiri" })).toBeDisabled();
  await checkbox.check();
  await page.getByRole("button", { name: "Berikan akses mandiri" }).click();
  await expect(page.getByRole("status")).toContainText("Akses laporan mandiri diberikan");
  expect(standaloneBody).toEqual({ assessmentSessionId, reportId, psychologistId, consent: true });
});


test("lost booking response reconciles the persisted appointment without a second POST", async ({ page }) => {
  let posts = 0;
  await page.route("**/api/psychologists/*/availability?*", route => route.fulfill({ json: success([{ availabilityId: "slot", date, sessionType: "MORNING", startTime: "09:00", endTime: "11:00", status: "AVAILABLE" }]) }));
  await page.route("**/api/appointments/booking-context", route => route.fulfill({ json: context }));
  await page.route("**/api/appointments", route => {
    if (route.request().method() === "POST") { posts++; return route.abort("failed"); }
    return route.fulfill({ json: success([appointment]) });
  });
  await page.goto(`/?view=availability&today=${date}`);
  await page.getByRole("button", { name: "Pilih sesi" }).click();
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Konfirmasi pemesanan" }).click();
  await expect(page.getByText("Permintaan janji telah tersimpan.", { exact: false })).toBeVisible();
  await expect(page.getByRole("button", { name: "Konfirmasi pemesanan" })).toHaveCount(0);
  expect(posts).toBe(1);
});


test("psychologist approves a pending request then cancels with a mandatory reason and sees history", async ({ page }) => {
 let item = { ...appointment, status: "PENDING", participant: { fullName: "Peserta Uji", userType: "STUDENT" }, participantNote: null, assessmentDate: null, reportAccess: { status: "CONSENT_UNAVAILABLE" }, canAccept: true, canReject: true, canCancel: true, cancellationReason: null as string | null };
 const actions: unknown[] = [];
 await page.route("**/api/psychologist/appointments", route => route.fulfill({ json: success([item]) }));
 await page.route(`**/api/appointments/${appointmentId}/action`, route => {
  const input=route.request().postDataJSON(); actions.push(input);
  item={ ...item, status: input.operation === "ACCEPT" ? "CONFIRMED" : "CANCELLED", canAccept: false, canReject: false, canCancel: input.operation === "ACCEPT", cancellationReason: input.reason ?? null };
  return route.fulfill({ json: success(item) });
 });
 await page.goto("/?view=psychologist-appointments");
 await page.getByRole("button",{name:"Terima permintaan"}).click();
 await expect(page.getByRole("dialog")).toBeVisible();
 await page.getByRole("dialog").getByRole("button",{name:"Ya, lanjutkan"}).click();
 await expect(page.locator(".ph-appointment")).toContainText("Dikonfirmasi");
 await page.getByRole("button",{name:"Batalkan janji"}).click();
 await page.getByRole("dialog").getByRole("textbox").fill("   ");
 await page.getByRole("dialog").getByRole("button",{name:"Ya, lanjutkan"}).click();
 await expect(page.getByRole("alert")).toContainText("Alasan pembatalan wajib diisi");
 expect(actions).toHaveLength(1);
 await page.getByRole("dialog").getByRole("textbox").fill("  Berhalangan  ");
 await page.getByRole("dialog").getByRole("button",{name:"Ya, lanjutkan"}).click();
 await expect(page.getByRole("dialog")).toHaveCount(0);
 await page.getByRole("button",{name:"Riwayat",exact:true}).click();
 await expect(page.locator(".ph-appointment")).toContainText("Dibatalkan");
 await expect(page.locator(".ph-appointment")).toContainText("Berhalangan");
 expect(actions).toEqual([{operation:"ACCEPT"},{operation:"CANCEL",reason:"Berhalangan"}]);
});
