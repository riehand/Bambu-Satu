import { test } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { mockAll, views } from "./fixtures/sprint5";

// Phase 9 Sprint 5 (P9-07): screenshot capture for the visual audit and the
// before/after evidence. Runs only when SPRINT5_SHOTS names the output folder, e.g.
// SPRINT5_SHOTS=before. Vite harness with synthetic fixtures only.
const folder = process.env.SPRINT5_SHOTS;
const combos = (process.env.SPRINT5_COMBOS ?? "id-light").split(",");
const widths = (process.env.SPRINT5_WIDTHS ?? "1440,390").split(",").map(Number);
const only = process.env.SPRINT5_VIEWS?.split(",");

test.describe("sprint 5 capture", () => {
  test.skip(!folder, "set SPRINT5_SHOTS to capture screenshots");
  for (const view of views.filter(v => !only || only.includes(v.name))) {
    test(`capture ${view.name}`, async ({ page }) => {
      const dir = `test-results/phase9-sprint5/${folder}`;
      await mkdir(dir, { recursive: true });
      await mockAll(page, { chatbot: view.chatbot });
      for (const combo of combos) {
        const [locale, theme] = combo.split("-");
        await page.context().addCookies([{ name: "wb-locale", value: locale, url: "http://127.0.0.1:4173" }, { name: "wb-theme", value: theme, url: "http://127.0.0.1:4173" }]);
        for (const width of widths) {
          await page.setViewportSize({ width, height: 900 });
          await page.goto(view.url);
          await page.waitForLoadState("networkidle").catch(() => {});
          await page.waitForTimeout(150);
          await page.screenshot({ path: `${dir}/${view.name}-${combo}-${width}.png`, fullPage: true });
        }
      }
    });
  }
});
