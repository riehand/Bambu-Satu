# Phase 9 Sprint 5 — Final UI/UX Refinement (P9-07)

Status: **implemented locally, uncommitted**, on branch `feat/phase9-sprint5-uiux-refinement` (cut from the Sprint 4 commit `60f5b6a`). Not hosted-accepted and not production-ready.

## 1. Validator feedback

The prototype validator asked for an interface that feels more natural and intentionally designed, and less generically AI-generated. Sprint 5 treats this as a request for clearer hierarchy and less visual noise. It is not a redesign: the green identity, the token system and the working page structure stay as they are.

## 2. Method and baseline

- Every active harness view was captured with synthetic API fixtures (`tests/browser/fixtures/sprint5.ts`): public, participant, psychologist, Super Admin and shared components. Captures covered 1440 and 390 px in `id-light` and `en-dark` (`tests/browser/phase9-sprint5-capture.spec.ts`, which runs only when `SPRINT5_SHOTS` is set).
- The original mockups in `docs/mockups/` were used as the reference for the intended design.
- **Harness correction.** Before Sprint 5, the Vite harness loaded `globals.css` (Tailwind and base styles) only for the public pages, and did not serve `public/`. Components styled with Tailwind therefore looked unstyled in the harness, although the real app loads `globals.css` on every route. That affected the chatbot consent panel, the logout button and the admin controls. The harness now loads `globals.css` for every view and serves `public/`; these are test-only changes. All existing browser tests still pass with the change.
- The **before** screenshots were regenerated from the Sprint 4 commit in a temporary git worktree, with only those two harness corrections applied, so before and after are compared fairly. The worktree was removed afterwards.

## 3. Prioritised audit (confirmed problems)

| # | Priority | Where | Problem confirmed in the rendered UI | Resolution |
|---|---|---|---|---|
| A1 | High | Results → chatbot consent | The panel was one stack of plain sentences: no status emphasis, the recipient/purpose/duration terms ran together as prose, the consent checkbox was unseparated, and buttons all looked equal. It also sat **after** the assessment history. | Redesigned panel (§5); moved after the findings, explanations, next steps and privacy note, before the history. |
| A2 | High | Participant appointments; psychologist appointment list | The raw enum `MORNING` / `AFTERNOON` was shown to users in both languages. | Uses the localized session labels (`Pagi`/`Morning`, …). |
| A3 | High | Appointment rows (both roles) | Order was buttons → message → who/when, with the status chip in a different position on each row. Psychologist rows collapsed to half width. | Who/when/status first; details and lifecycle actions below a divider; rows span the full width. |
| A4 | Medium | Appointment actions | Developer jargon: "Tindakan lifecycle belum tersedia pada backend ini." / "…on this backend yet." | Plain wording: "Perubahan janji belum dapat dilakukan dari halaman ini." / "Changes to this appointment aren't available here yet." |
| A5 | Medium | Psychologist pending request | "Terima" and "Tolak" had equal primary weight. | Accept stays primary; Decline is secondary. |
| A6 | Medium | Consultation room, appointment lists | Refresh buttons were filled primary buttons, or a full-width bar above the list. Chat toggle was primary and on its own row. | Refresh and chat are secondary, sized to content; chat joins the action row. |
| A7 | Medium | All shells (participant, psychologist, admin) | Logout was a filled primary button in Tailwind, competing with page actions. | Quiet secondary `wb-logout` style with a visible focus ring. |
| A8 | Medium | Results next steps | Four equal-weight buttons, including "Simpan tetap pribadi" (a link back to the dashboard) that looked like an action. | One primary, one secondary, two text links. |
| A9 | Medium | Results heading | A separate meta row ("Asesmen selesai · Pribadi" … "Laporan web tersedia") floated with a wide gap. | Merged into one eyebrow above the heading. |
| A10 | Medium | Assessment review | 35 separately boxed rows (card-in-card). | One divided list with a single border; rows keep their focus ring. |
| A11 | Low | Participant sidebar | "Pendamping AI · Belum diaktifkan" wrapped into a cramped side-by-side badge. | The status note sits under the label. |
| A12 | Low | Questionnaire | Question statements were set as 30/24 px page titles. | 26/21 px, so long statements read as text. |
| A13 | Low | Admin overview | KPI tiles were large; on mobile 7 tiles took roughly 900 px. | Denser tiles and type (same grid behaviour). |

Considered but **not changed**:
- **Disabled lifecycle buttons on consultation history rows.** These rows still show check-in/start/end as disabled controls with reasons. Existing lifecycle tests rely on those visible reasons ("Waktu konsultasi telah berakhir."), so removing them would change tested behaviour.
- **"Kembali ke ringkasan" links between psychologist dashboard sections.** These are Sprint 3 behaviour for anchor arrivals and were left as they are.
- **Dashboard copy such as "Pengingat kecil".** It was judged to be brand voice and not changed.

## 4. Improvements by role and page

- **Participant**
  - Results: heading, next-step hierarchy, and the chatbot consent placement and design.
  - Review list and question type scale.
  - Appointment centre: row structure, localized sessions, plain lifecycle wording, compact reload, styled text links.
  - Sidebar status note; logout.
  - Clinical wording, scores, interpretations and disclaimers are unchanged.
- **Psychologist**
  - Appointment list: full-width rows, status chip beside the name, localized session, secondary Decline, compact secondary reload.
  - Consultation room: secondary refresh and chat toggle, chat button in the action row.
  - Logout.
  - The profile route, fields, save acknowledgement, unsaved-change guard and directory restoration are untouched.
- **Super Admin**
  - Denser KPI tiles; the header logout is now secondary.
  - No new data: no individual answers, scores, reports or conversation content.
- **Shared**: `wb-logout`, `wb-link-button` and `wb-text-links` styles, all built on the existing `--wb-*` tokens. No hard-coded colours were added.

## 5. Chatbot consent panel

File: `src/components/participant/chatbot-consent-connected.tsx`; styles are in `participant.css`.

- **Placement.** `ResultsView` takes a `followUp` slot. The results page passes the panel there, so it renders after the score cards, the non-diagnosis notice, the explanation and trend, the next steps and the privacy note, and before the history.
- **Header.**
  - "Langkah opsional / Optional step" eyebrow above the approved Indonesian heading (`lang="id"`).
  - A status pill (`role="status"`) with a coloured dot for active, a warning tone for unavailable and a neutral tone otherwise.
  - Expiry ("Berlaku hingga / Valid until") under the pill.
- **Disclosures** are always visible before any control, and none is collapsed:
  1. The two approved paragraphs, verbatim, `lang="id"`.
  2. The notice terms as a labelled list (recipient, processing scope, duration, retention, withdrawal terms, approval reference), with values rendered exactly as configured.
  3. The separate-consent paragraph, verbatim.
  4. The "sharing switched off" notice when disabled.
- **Consent.** The unticked statement checkbox (verbatim) and the primary grant button sit together in one bordered block. Grant stays disabled until the box is ticked.
- **Withdraw** is a secondary button; reload is a text button.
- **Unchanged.** Request bodies, the policy version, the duration source, exact-grant revoke, LATEST_CONSENTED behaviour, the gateway, the release policy and the enable gating. Sharing stays disabled unless configured.
- **States covered by tests:** loading, not given, active, withdrawn, expired, unavailable and suspended, in both languages.

## 6. Language and theme review

- All four combinations were captured at 1440 and 390 px (`after/`, 96 screenshots in the working capture). The no-overflow test runs every view in `en/dark` at 360, 390, 768, 1024 and 1440 px.
- The Sprint 4 language-reactive message fixes are preserved. The Sprint 4 preference tests (answers, profile edits, booking selection and chat drafts kept across switches) all still pass.
- New UI copy was added in both catalogs: `optional`, `termsTitle`, `durationLabel`/`durationValue`, and the new lifecycle wording. Parity is enforced by `tests/i18n-preferences.test.ts`.

### Translation-review checklist (owner or institution)

None of these English texts is formally approved. Each should be compared with its Indonesian source:

1. `assessment.ts` `approvedLanguage`: the English notice that instruments stay in approved Indonesian.
2. `participant.ts` `chatbot.approvedWording` and `chatbot.disabled`: chatbot consent framing and the switched-off notice.
3. `participant.ts` `chatbot.*` term labels (recipient, processing scope, duration, retention, withdrawal terms, approval reference).
4. `assessment.ts` `results.notDiagnosis` and the trend note: the non-diagnostic explanation of scoring.
5. `common.ts` `emergency` and `public.ts` urgent-help FAQ/legal line: emergency wording.
6. `assessment.ts` `resumeNote` and `codes.PROCESSING_CONSENT_REQUIRED`: processing-consent references.
7. `services.ts` `codes.CONSULTATION_POLICY_PENDING` and `consultation.devNotice`: policy status.
8. `booking.ts` report-consent and re-consent sentences: psychologist report access.

Unchanged and not translated: the DASS-21/WEMWBS items, instructions and response labels, the processing consent statement, and the authoritative chatbot disclosures.

## 7. Responsive and accessibility evidence

- **No horizontal page overflow** for any of the 24 audited views at 360/390/768/1024/1440 px in `en/dark`, which has the longest labels (`phase9-sprint5-uiux.spec.ts`).
- **Focus.** Logout, text-link buttons, the consent checkbox and the review rows have visible focus rings, and logout has a test that checks for one. Existing keyboard, live-region and reduced-motion tests still pass.
- **Consent semantics.** One `role="status"` per panel, a labelled `dl` of terms, `lang="id"` on approved text, and the heading linked through `aria-labelledby`.
- WCAG 2.2 AA is a target. Contrast pairs are enforced by the Sprint 4 token test. This is not a compliance claim.

## 8. Real Next.js runtime and performance

**Setup.** An **isolated production build**:
- A copy of `src`, `public` and `prisma` plus the config, under the ignored `.tmp/`, with **no `.env` files**.
- Dummy, unreachable endpoints (`127.0.0.1:9`) for Supabase and PostgreSQL.
- Built with `next build` and served with `next start` on 127.0.0.1:3100.
- No real service was contacted: the browser recorded zero external requests. The copy was deleted afterwards.

**Findings** (public and auth routes; authenticated routes need real auth and a database):

| Check | Result |
|---|---|
| Route rendering | All pages ◐ Partial Prerender; API routes ƒ; proxy present. |
| Static shell | Contains the `wb-boot` fallback and the pre-paint script on every probed route. The content streams in the same response; local first byte was 10–90 ms after warm-up, and 263 ms on a cold first hit. This is local timing only, not a performance claim. |
| Initial HTML language | `<html lang="id" data-theme="light">` for every cookie combination: **the outer-HTML limitation remains**. The streamed content wrapper carries the correct `lang` (`en` with the English cookie); tampered cookies fall back to `id`. |
| Pre-paint | At `DOMContentLoaded`, `html` already has `data-theme="dark"`, `lang="en"` and the dark background for the en/dark cookie, so there is no flash. |
| Hydration | No hydration warnings, console errors or page errors on `/`, `/help`, `/auth/login` in either preference set. |
| Persistence | The language cookie is written on switch; the theme persists across reload. |
| `router.refresh()` | On `/auth/login`, typed email and password survive a language switch, and the input is the same DOM node (no remount). |
| No JavaScript (en/dark cookies) | Content is English with `lang="en"` on the wrapper; `html` stays `id`/`light`. **The no-JS dark-theme limitation remains.** |
| Client JS on `/` | 14 scripts, about 786 KB uncompressed. The largest is react-dom (224 KB). **The i18n catalog chunk for both languages and all roles is 117 KB (34 KB gzip) and loads on every page, including the landing page.** |

Recommendation for Sprint 6: load catalogs per locale or per role (for example, server-provided dictionary for the active locale plus lazy loading of the other locale on switch). This would remove most of the 117 KB from public pages. The cost is not a defect, so the preference architecture was not rewritten in Sprint 5.

**Not verified (carried to Sprint 6):** authenticated participant, psychologist and admin routes in a real build, which need a safe local Supabase/PostgreSQL fixture environment. Hosted behaviour (HTTPS cookies, CDN, cold starts) is also unverified.

## 9. Screenshots

Before and after, representative views: `docs/phase9-sprint5/before/` and `docs/phase9-sprint5/after/`.
- `results-id-light-1440.png`, `results-en-dark-390.png`: consent placement and heading.
- `chatbot-consent-active-en-dark-390.png`, `chatbot-consent-id-light-1440.png`: the panel.
- `appointments-id-light-1440.png`, `psychologist-dashboard-id-light-1440.png`: rows, sessions, actions.
- `questionnaire-review-id-light-1440.png`, `admin-en-dark-390.png`, `landing-en-dark-390.png`, `dashboard-id-light-390.png`.

The full working capture (96 PNGs, 24 views × 2 combinations × 2 widths) can be regenerated with `SPRINT5_SHOTS=after SPRINT5_COMBOS=id-light,en-dark npx playwright test tests/browser/phase9-sprint5-capture.spec.ts`. Playwright clears `test-results/` at the start of each run, so durable evidence lives in `docs/`.

## 10. Test results (run sequentially on 14 Dec 2026)

| Check | Result |
|---|---|
| Vitest | **911/911 passed** (73 files) |
| Browser (Playwright, msedge, Vite harness, mocked APIs) | **269 passed**; 24 skipped are the opt-in screenshot captures. That is the Sprint 4 233, plus 36 new tests in `phase9-sprint5-uiux.spec.ts`, plus one adjusted assertion in `chatbot-consent.spec.ts`: the duration is now a labelled term, and both label and value are checked. |
| `npm run build:vercel` | Pass. The same three sanitized `ASSESSMENT_API` build logs appear as in earlier sprints. |
| `tsc --noEmit` | Pass |
| ESLint | 0 problems |
| `git diff --check` | Pass |

The browser results come from the mocked Vite harness. They are not real Next.js runtime evidence (see §8, run separately and only for public/auth routes) and not hosted acceptance.

## 11. Limitations and approvals

- **Approvals still needed:**
  - The English translations (checklist in §6).
  - The chatbot notice values (configuration) and the release policy, which are unchanged and still disabled by default.
- **Remaining limitations:**
  - The outer `<html>` language and the no-JS dark theme (§8).
  - The client bundle carries both catalogs.
  - Authenticated routes are not runtime-verified.
  - History rows keep disabled lifecycle controls (§3).
- The before screenshots use the corrected harness (§2), not the Sprint 4 harness as it was.

## 12. Sprint 6 acceptance checklist

1. **Real Next.js runtime**
   - Authenticated participant, psychologist and admin flows in an isolated build with local Supabase and PostgreSQL fixtures.
   - Hydration and preference checks repeated on those routes.
   - Catalog splitting evaluated.
2. **Hosted end-to-end acceptance** on staging:
   - Sign-up and confirmation, login, assessment (save, resume, submit), results and history.
   - Booking, consultation and chat, the psychologist profile, and admin.
   - Both languages and themes, over HTTPS cookies.
3. **English translation approval**: owner or institution sign-off on the §6 checklist, plus a decision on an approved English version of the instruments (none exists).
4. **Deployment and rollback readiness**: environment inventory, migration status (none in Phases 9.4–9.5), the Vercel promotion/rollback procedure, a monitoring/log check, and the chatbot release policy confirmed as disabled.
5. **Final Capstone documentation**: architecture, security model, test evidence (mocked versus runtime versus hosted), user guides per role, and known limitations.

## 13. Sprint 6 readiness

Sprint 5 is locally complete and verified with synthetic data. Recommendation: review and commit Sprint 5, then start Sprint 6 with item 1 (authenticated real-runtime verification) before hosted acceptance.
