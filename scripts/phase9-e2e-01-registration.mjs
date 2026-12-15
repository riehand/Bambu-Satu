// E2E step 1: real registration + email confirmation through the local mailbox, for three NEW
// synthetic accounts (participant, psychologist candidate, Super Admin candidate). Roles of the
// latter two are changed afterwards by the operator workflow (scripts/phase9-e2e-provision.mjs role).
import { randomBytes } from "node:crypto";
import { existsSync, writeFileSync } from "node:fs";
import { BASE, accountsFile, launch, login, newestMailFor, confirmationLink, recorder, sql, wait } from "./phase9-e2e-lib.mjs";

const { attempt, save, record } = recorder(existsSync(accountsFile) ? "01-registration-recheck.json" : "01-registration.json");
const tag = Date.now().toString(36);
const make = (kind, userType) => ({
  kind, fullName: `E2E Sintetis ${kind} ${tag}`, userType, institutionalId: `E2E-${kind.slice(0, 3).toUpperCase()}-${tag}`.slice(0, 40),
  phoneNumber: "081200000000", email: `e2e-${kind}-${tag}@example.test`, password: `E2e!${randomBytes(12).toString("hex")}`,
});
if (existsSync(accountsFile)) {
  // Re-check mode: a separate never-confirmed account proves the refusal and the resend path.
  const { browser, context } = await launch(); const page = await (await context()).newPage();
  const person = make("unconfirmed", "STUDENT");
  await page.goto(`${BASE}/auth/register`);
  for (const [id, v] of [["fullName", person.fullName], ["institutionalId", person.institutionalId], ["email", person.email], ["phoneNumber", person.phoneNumber], ["password", person.password], ["confirmPassword", person.password]]) await page.locator("#" + id).fill(v);
  await Promise.all([page.waitForResponse(r => r.url().endsWith("/api/auth/register")), page.locator("form button[type=submit]").click()]);
  await attempt("Registration", "unconfirmed account: login refused (403 EMAIL_NOT_CONFIRMED)", async () => {
    await page.goto(`${BASE}/auth/login`);
    await page.locator("#email").fill(person.email); await page.locator("#password").fill(person.password);
    const [response] = await Promise.all([page.waitForResponse(r => r.url().endsWith("/api/auth/login")), page.getByRole("button", { name: /^(Masuk|Sign in)$/ }).click()]);
    const body = await response.json().catch(() => ({}));
    if (response.ok() || response.status() !== 403 || body?.error?.code !== "EMAIL_NOT_CONFIRMED") throw new Error(`${response.status()} ${body?.error?.code}`);
    await page.getByRole("alert").first().waitFor();
    if (!new URL(page.url()).pathname.startsWith("/auth/login")) throw new Error("navigated away");
    return { detail: `403 EMAIL_NOT_CONFIRMED, alert shown, stays on login` };
  });
  await attempt("Registration", "unconfirmed account: resend delivers a second email", async () => {
    const before = Date.now() - 500;
    await wait(1100); // GoTrue SMTP max frequency in this stack is 1s
    const [response] = await Promise.all([page.waitForResponse(r => r.url().endsWith("/api/auth/resend")), page.getByRole("button", { name: /kirim ulang|resend/i }).click()]);
    if (!response.ok()) throw new Error("resend " + response.status());
    for (let i = 0; i < 20; i++) { const mail = newestMailFor(person.email, before); if (mail && confirmationLink(mail)) return { detail: "resend 2xx; new confirmation mail" }; await wait(1000); }
    throw new Error("no resent mail");
  });
  await attempt("Registration", "unconfirmed account: still unconfirmed in Auth", async () => {
    const v = sql(`SELECT email_confirmed_at IS NULL FROM auth.users WHERE lower(email)=lower('${person.email}')`);
    if (v !== "t") throw new Error(v); return { detail: "email_confirmed_at NULL" };
  });
  save({ mode: "recheck" }); await browser.close(); process.exit(0);
}
const people = [make("participant", "STUDENT"), make("psychologist", "LECTURER"), make("superadmin", "LECTURER")];
writeFileSync(accountsFile, JSON.stringify({ created: new Date().toISOString(), people }, null, 2)); // ignored, local only

const { browser, context, hosts, consoleErrors } = await launch();
for (const person of people) {
  const ctx = await context(); const page = await ctx.newPage();
  const started = Date.now() - 1000;
  await attempt("Registration", `${person.kind}: register via UI`, async () => {
    await page.goto(`${BASE}/auth/register`);
    await page.locator("#fullName").fill(person.fullName);
    await page.locator("#userType").selectOption(person.userType);
    await page.locator("#institutionalId").fill(person.institutionalId);
    await page.locator("#email").fill(person.email);
    await page.locator("#phoneNumber").fill(person.phoneNumber);
    await page.locator("#password").fill(person.password);
    await page.locator("#confirmPassword").fill(person.password);
    const [response] = await Promise.all([page.waitForResponse(r => r.url().endsWith("/api/auth/register")), page.locator("form button[type=submit]").click()]);
    const body = await response.json();
    if (response.status() !== 202 || body.result !== "CONFIRMATION_PENDING") throw new Error(`${response.status()} ${body.result}`);
    return { detail: "202 CONFIRMATION_PENDING" };
  });
  await attempt("Registration", `${person.kind}: login refused before confirmation`, async () => {
    await page.goto(`${BASE}/auth/login`);
    await page.locator("#email").fill(person.email); await page.locator("#password").fill(person.password);
    const [response] = await Promise.all([page.waitForResponse(r => r.url().endsWith("/api/auth/login")), page.getByRole("button", { name: /^(Masuk|Sign in)$/ }).click()]);
    const body = await response.json().catch(() => ({}));
    if (response.ok() || response.status() !== 403 || body?.error?.code !== "EMAIL_NOT_CONFIRMED") throw new Error(`${response.status()} ${body?.error?.code}`);
    if (!new URL(page.url()).pathname.startsWith("/auth/login")) throw new Error("navigated away");
    return { detail: `${response.status()} ${body.error.code}` };
  });
  const link = await attempt("Registration", `${person.kind}: confirmation email in local mailbox`, async () => {
    for (let i = 0; i < 30; i++) { const mail = newestMailFor(person.email, started); if (mail) { const href = confirmationLink(mail); if (!href) throw new Error("no confirm link"); return { detail: new URL(href).pathname, href }; } await wait(1000); }
    throw new Error("no mail received");
  });
  await attempt("Registration", `${person.kind}: confirm link verifies and redirects`, async () => {
    if (!link?.href) throw new Error("no link");
    await page.goto(link.href);
    const url = new URL(page.url());
    if (url.pathname !== "/auth/login" || url.searchParams.get("notice") !== "confirmed") throw new Error(url.pathname + url.search);
    const confirmed = sql(`SELECT email_confirmed_at IS NOT NULL FROM auth.users WHERE lower(email)=lower('${person.email}')`);
    if (confirmed !== "t") throw new Error("not confirmed in Auth");
    return { detail: "notice=confirmed; Auth email_confirmed_at set" };
  });
  await attempt("Registration", `${person.kind}: profile row created as PARTICIPANT`, async () => {
    const row = sql(`SELECT role||'|'||is_active||'|'||user_type FROM public.users WHERE lower(email)=lower('${person.email}')`);
    if (!row.startsWith("PARTICIPANT|true")) throw new Error(row);
    return { detail: row };
  });
  await attempt("Registration", `${person.kind}: login after confirmation`, async () => {
    const path = await login(page, person);
    if (path !== "/participant/dashboard") throw new Error(path);
    return { detail: path };
  });
  await attempt("Registration", `${person.kind}: confirmation link cannot be replayed`, async () => {
    if (!link?.href) throw new Error("no link");
    await page.goto(link.href);
    const url = new URL(page.url());
    if (url.searchParams.get("notice") === "confirmed") throw new Error("replay accepted");
    return { detail: url.search };
  });
  await ctx.close();
}
record("Isolation", "Browser hosts contacted", [...hosts].every(h => h.startsWith("127.0.0.1:")) ? "PASS" : "FAIL", [...hosts].join(","));
save({ consoleErrors });
await browser.close();
