// Shared helpers for the Phase 9 E2E acceptance scripts (disposable local stack only).
// Credentials come from ignored .tmp files and are never printed or written to evidence.
import { chromium } from "playwright";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { createHmac, randomUUID } from "node:crypto";
import { resolve } from "node:path";

export const BASE = process.env.E2E_BASE ?? "http://127.0.0.1:55530";
export const OUT = resolve(".tmp/phase9-e2e");
export const MAILBOX = resolve(OUT, "mailbox");
mkdirSync(resolve(OUT, "shots"), { recursive: true });
if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(BASE)) throw new Error("Loopback base URL required");

export const accountsFile = resolve(OUT, "accounts.json");
export const accounts = () => JSON.parse(readFileSync(accountsFile, "utf8"));
export const legacy = {
  s1: () => JSON.parse(readFileSync(".tmp/phase4-sprint1/browser-local.json", "utf8")),
  s3: () => JSON.parse(readFileSync(".tmp/phase4-sprint3/browser-local.json", "utf8")),
};
// Read-only evidence queries against the disposable clone (supabase_admin inside the container).
export const sql = query => execFileSync("docker", ["exec", "-i", "wb-e2e-db", "psql", "-X", "-At", "-F", "|", "-U", "supabase_admin", "-d", "wellbeing_phase3_rehearsal", "-c", query], { encoding: "utf8" }).trim();
// Fixture-only operator change (time shift of one synthetic appointment), documented in the report.
export const fixtureSql = sql;

export function recorder(file) {
  const results = [];
  const record = (area, check, status, detail = "") => { results.push({ area, check, status, detail }); console.log(`${status.padEnd(7)} ${area} | ${check}${detail ? " | " + detail : ""}`); };
  const attempt = async (area, check, fn) => {
    try { const r = await fn(); record(area, check, r?.status ?? "PASS", r?.detail ?? ""); return r; }
    catch (e) { record(area, check, "FAIL", String(e?.message ?? e).split("\n")[0].slice(0, 240)); return null; }
  };
  const save = extra => writeFileSync(resolve(OUT, file), JSON.stringify({ at: new Date().toISOString(), base: BASE, results, ...extra }, null, 2));
  return { results, record, attempt, save };
}

export async function launch() {
  const browser = await chromium.launch({ channel: "msedge" });
  const hosts = new Set(), consoleErrors = [];
  async function context(options = {}) {
    const { prefs = {}, viewport = { width: 1280, height: 860 } } = options;
    const ctx = await browser.newContext({ viewport });
    const cookies = Object.entries(prefs).map(([name, value]) => ({ name, value, url: BASE }));
    if (cookies.length) await ctx.addCookies(cookies);
    ctx.on("request", r => { try { hosts.add(new URL(r.url()).host); } catch {} });
    ctx.on("page", p => {
      p.on("console", m => { const t = m.text(); if (m.type() === "error" || /hydrat/i.test(t)) consoleErrors.push(`${safePath(p.url())}: ${t.slice(0, 200)}`); });
      p.on("pageerror", e => consoleErrors.push(`${safePath(p.url())}: pageerror ${String(e).slice(0, 200)}`));
    });
    return ctx;
  }
  return { browser, context, hosts, consoleErrors };
}
const safePath = url => { try { return new URL(url).pathname; } catch { return "?"; } };

export async function login(page, user) {
  await page.goto(`${BASE}/auth/login`);
  await page.locator("#email").fill(user.email);
  await page.locator("#password").fill(user.password);
  await page.getByRole("button", { name: /^(Masuk|Sign in)$/ }).click();
  await page.waitForURL(u => !u.pathname.startsWith("/auth/login"), { timeout: 30000 });
  return new URL(page.url()).pathname;
}
// Same-origin API call from the signed-in page (Origin header set by the browser).
export const api = (page, path, init = {}) => page.evaluate(async ([p, i]) => {
  const r = await fetch(p, { ...i, headers: { "Content-Type": "application/json", ...(i.headers ?? {}) } });
  const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch {}
  return { status: r.status, json, text: text.slice(0, 400) };
}, [path, init]);

export function newestMailFor(email, after = 0) {
  if (!existsSync(MAILBOX)) return null;
  const items = readdirSync(MAILBOX).filter(f => f.endsWith(".json")).map(f => ({ f, t: Number(f.split("-")[0]), meta: JSON.parse(readFileSync(resolve(MAILBOX, f), "utf8")) }))
    .filter(x => x.t >= after && x.meta.to.some(t => t.toLowerCase() === email.toLowerCase())).sort((a, b) => b.t - a.t);
  if (!items.length) return null;
  return readFileSync(resolve(MAILBOX, items[0].meta.file), "utf8");
}
export function confirmationLink(raw) {
  // Undo quoted-printable soft breaks/encoding, then take the template's link.
  const text = raw.replace(/=\r?\n/g, "").replace(/=3D/gi, "=").replace(/&amp;/g, "&");
  return text.match(/href="(http:\/\/127\.0\.0\.1:\d+\/auth\/confirm\?token_hash=[^"]+)"/)?.[1] ?? null;
}
export const wait = ms => new Promise(r => setTimeout(r, ms));
export { randomUUID, createHmac };
