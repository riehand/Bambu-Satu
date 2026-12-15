import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Phase 9 Sprint 6 regression: next.config.ts sends every *.css file through the
// Tailwind Turbopack loader `as: "*.css"`, so a CSS Module compiles to unscoped
// global rules while its JS import resolves to an empty object. In the real Next.js
// runtime the preference controls and back links rendered `class="undefined"`;
// the Vite harness resolves CSS Modules normally and did not show it.
function files(dir: string): string[] {
  return readdirSync(dir).flatMap(name => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : [path];
  });
}
const source = files("src");

describe("stylesheet scoping in the Next.js build", () => {
  it("keeps the Tailwind loader rule that makes CSS Modules unscoped visible to this guard", () => {
    expect(readFileSync("next.config.ts", "utf8")).toMatch(/"\*\.css":\s*\{[^}]*as:\s*"\*\.css"/);
  });
  it("has no CSS Module files or imports under src", () => {
    expect(source.filter(path => path.endsWith(".module.css"))).toEqual([]);
    const imports = source.filter(path => /\.(tsx?|jsx?)$/.test(path) && /\.module\.css["']/.test(readFileSync(path, "utf8")));
    expect(imports).toEqual([]);
  });
  it("renders prefixed global classes for the preference controls and back navigation", () => {
    const controls = readFileSync("src/components/preferences/preference-controls.tsx", "utf8");
    const back = readFileSync("src/components/back-navigation.tsx", "utf8");
    for (const name of ["wb-pref", "wb-pref-group", "wb-pref-option", "wb-pref-word", "wb-pref-sr"]) expect(controls).toContain(name);
    expect(back.match(/className="wb-back"/g)).toHaveLength(2);
    const css = readFileSync("src/components/preferences/preference-controls.css", "utf8") + readFileSync("src/components/back-navigation.css", "utf8");
    for (const selector of [".wb-pref{", ".wb-pref-group{", ".wb-pref-option{", ":is(a,button).wb-back.wb-back{", ":is(a,button).wb-back.wb-back svg{"]) expect(css).toContain(selector);
    expect(css).not.toMatch(/(^|[}\s,])\.(controls|group|option|word|srOnly|back)\b/);
  });
  it("lets back links outrank area-wide link and button rules", () => {
    // `.wb-app a` and `.admin-console button` are (0,1,1); the back link must be higher
    // so its underline, colour and borderless look survive in every area.
    const specificity = (selector: string) => {
      const classes = (selector.match(/\.[A-Za-z][\w-]*/g) ?? []).length;
      const elements = /^:is\((a|button)(,(a|button))*\)/.test(selector) ? 1 : (selector.match(/(^|\s)[a-z]+/g) ?? []).length;
      return classes * 100 + elements;
    };
    const back = readFileSync("src/components/back-navigation.css", "utf8").match(/^([^{\n]+)\{display:inline-flex/m)?.[1] ?? "";
    expect(back).toBe(":is(a,button).wb-back.wb-back");
    for (const [file, rule] of [["src/app/participant/participant.css", ".wb-app a"], ["src/components/admin/console.css", ".admin-console button"]] as const) {
      expect(readFileSync(file, "utf8")).toContain(rule);
      expect(specificity(back)).toBeGreaterThan(specificity(rule));
    }
  });
});
