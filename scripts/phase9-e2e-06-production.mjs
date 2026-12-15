// E2E step 6: production build (`next build` + `next start`, NODE_ENV=production) on loopback,
// started by `node scripts/phase9-e2e-stack.mjs production`. Exercises what the production build
// can serve without weakening the restricted DAL guard: public pages in both languages and themes,
// security headers, protected-route redirects, unauthenticated API denial, and the observed
// behaviour of a sign-in (expected to stop at the DAL guard, which refuses the local runtime).
import { resolve } from "node:path";
import { OUT, accounts, launch, recorder } from "./phase9-e2e-lib.mjs";

const PROD = "http://127.0.0.1:55531";
const { attempt, save } = recorder("06-production.json");
const participant = accounts().people.find(p => p.kind === "participant");
const { browser, context, hosts, consoleErrors } = await launch();

for (const path of ["/", "/auth/login", "/auth/register", "/help", "/privacy"]) {
  await attempt("Public", `GET ${path} (production build)`, async () => {
    const r = await fetch(PROD + path, { redirect: "manual" });
    const h = r.headers;
    const sec = ["content-security-policy", "x-content-type-options", "referrer-policy", "x-frame-options", "permissions-policy"].filter(k => h.get(k));
    if (r.status !== 200) throw new Error(String(r.status));
    return { detail: `200 · headers ${sec.join(",") || "none"} · cache ${h.get("cache-control") ?? "-"}` };
  });
}
await attempt("Public", "Preferences render: id/en × light/dark on landing and login (UI)", async () => {
  const out = [];
  for (const locale of ["id", "en"]) for (const theme of ["light", "dark"]) {
    const page = await (await context({ prefs: { "wb-locale": locale, "wb-theme": theme }, baseURL: PROD })).newPage();
    for (const path of ["/", "/auth/login"]) {
      await page.goto(PROD + path);
      const lang = await page.locator("html").getAttribute("lang");
      const dataTheme = await page.locator("html").getAttribute("data-theme");
      if (lang !== locale || dataTheme !== theme) throw new Error(`${path} ${locale}/${theme}: lang ${lang} theme ${dataTheme}`);
    }
    await page.screenshot({ path: resolve(OUT, `shots/production-login-${locale}-${theme}-1280.png`) });
    out.push(`${locale}/${theme}`);
    await page.close();
  }
  return { detail: `lang/theme applied for ${out.join(", ")}` };
});
for (const path of ["/participant/dashboard", "/psychologist/dashboard", "/admin/dashboard"]) {
  await attempt("Protected", `${path} without session redirects to login`, async () => {
    const r = await fetch(PROD + path, { redirect: "manual" });
    const location = r.headers.get("location") ?? "";
    if (![302, 303, 307, 308].includes(r.status) || !location.includes("/auth/login")) throw new Error(`${r.status} ${location}`);
    return { detail: `${r.status} → ${location.replace(PROD, "")}` };
  });
}
for (const [method, path] of [["GET", "/api/appointments"], ["GET", "/api/admin/users"], ["GET", "/api/assessment/quota"], ["POST", "/api/chatbot/consent"]]) {
  await attempt("API", `${method} ${path} unauthenticated is refused`, async () => {
    const r = await fetch(PROD + path, { method, headers: { "content-type": "application/json", origin: PROD }, body: method === "POST" ? "{}" : undefined });
    const body = await r.json().catch(() => ({}));
    if (r.status !== 401 || body?.error?.code !== "UNAUTHORIZED") throw new Error(`Expected 401 UNAUTHORIZED; received ${r.status} ${body?.error?.code ?? "missing-code"}`);
    return { detail: `${r.status} ${body?.error?.code ?? ""}` };
  });
}
await attempt("API", "Cross-origin POST to auth is refused", async () => {
  const r = await fetch(PROD + "/api/auth/login", { method: "POST", headers: { "content-type": "application/json", origin: "http://evil.example" }, body: JSON.stringify({ email: "x@example.test", password: "x" }) });
  const body = await r.json().catch(() => ({}));
  if (r.status !== 403 || body?.error?.code !== "INVALID_ORIGIN") throw new Error(`Expected 403 INVALID_ORIGIN; received ${r.status} ${body?.error?.code ?? "missing-code"}`);
  return { detail: `${r.status} ${body.error.code}` };
});
await attempt("Authenticated", "Sign-in on production build (observation: restricted DAL refuses local runtime)", async () => {
  const page = await (await context({ prefs: { "wb-locale": "en" } })).newPage();
  await page.goto(PROD + "/auth/login");
  await page.locator("#email").fill(participant.email); await page.locator("#password").fill(participant.password);
  const [resp] = await Promise.all([page.waitForResponse(r => r.url().endsWith("/api/auth/login")), page.getByRole("button", { name: /^(Masuk|Sign in)$/ }).click()]);
  const body = await resp.json().catch(() => ({}));
  await page.waitForTimeout(2000);
  return { status: "INFO", detail: `login ${resp.status()} ${body?.error?.code ?? "ok"} · landed ${new URL(page.url()).pathname}` };
});

const foreign = [...hosts].filter(h => !h.startsWith("127.0.0.1:"));
await attempt("Isolation", "Browser hosts contacted", async () => { if (foreign.length) throw new Error(foreign.join(",")); return { detail: [...hosts].join(",") }; });
save({ consoleErrors });
await browser.close();
