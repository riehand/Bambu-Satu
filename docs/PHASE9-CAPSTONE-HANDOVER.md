# WellBeing Hub — Phase 9 Capstone Handover Summary

Prepared 14 December 2026 (Sprint 6, P9-08). This maps the post-validation feedback and the six additional requested features to what was built and how it was verified. "Local" evidence means synthetic data on a developer machine, either the mocked Vite harness or the isolated real Next.js runtime. None of it is hosted or production acceptance, which is still open (see `PHASE9-RELEASE-CHECKLIST.md`).

## 1. Validator feedback → implementation

| Feedback from prototype validation | What was done | Where | Evidence |
|---|---|---|---|
| Complete the integration of existing features; recover correctly from failures | Save feedback and single active save, no false empty states after failed refresh, no navigation on invalid responses, auth/service failures kept separate from logout | Sprint 1 `ee4f97b` | `PHASE9-SPRINT1-FUNCTIONAL-REFINEMENT.md`; Sprint 6 real-runtime checks of save, resume, stale revision and failure classification |
| Ready to work with more psychologists | Dedicated professional profile route, directory driven by authoritative profiles, filter restoration | Sprint 3 `894815e` | `PHASE9-SPRINT3-PSYCHOLOGIST-MANAGEMENT.md`; Sprint 6 real runtime: profile route, ownership, directory/detail |
| Interface should feel natural and intentionally designed, not generic | Hierarchy, action weight, appointment rows, consent panel, review list, density | Sprint 5 `4462e8a` | `PHASE9-SPRINT5-UIUX-REFINEMENT.md` with before/after screenshots |
| Ready for demonstration and deployment | Release-candidate audit, isolated real-runtime acceptance, release plan, translation package, guides | Sprint 6 (uncommitted) | `PHASE9-SPRINT6-FINAL-ACCEPTANCE.md`, `PHASE9-RELEASE-CHECKLIST.md` |

## 2. The six additional requested features

| # | Requested feature | Implementation | Evidence | Status |
|---|---|---|---|---|
| 1 | Clear feedback on **Save and Continue** | Immediate saving state, success only after server acknowledgement, choice kept on failure, retry without false success | Sprint 1 browser tests; Sprint 6 real runtime: one PUT per selection, revision +1, no duplicate write, 409 on stale revision | Local: verified · Hosted: open |
| 2 | Consistent **previous-page navigation** | Deterministic internal back destinations, focus return, filters kept | Sprint 1/3 browser tests; Sprint 6 real runtime: Previous shows the saved answer; directory back. **Sprint 6 fixed the back-link styling in the real build** (§3). | Local: verified · Hosted: open |
| 3 | **Separate introductions** before DASS-21 and WEMWBS | Dedicated introduction per instrument; WEMWBS only after authoritative DASS-21 completion; wording, scoring, consent unchanged | Sprint 2 `d10873a` tests; Sprint 6 real runtime: resume enters the correct instrument | Local: verified · Hosted: open |
| 4 | **Psychologist profile** with its own menu | `/psychologist/profile` (*Profil saya*), ownership, save acknowledgement, unsaved-change guard | Sprint 3 tests; Sprint 6 real runtime: route and API 200, edit kept across a language switch, other psychologists' data refused (404) | Local: verified · Hosted: open |
| 5 | **Indonesian / English** switch | Cookie preference, catalogs with type-enforced parity, re-translating client messages, instruments kept in approved Indonesian | Sprint 4 `60f5b6a`; Sprint 6 real runtime in all four combinations; translation package | Local: verified · **English text not approved** |
| 6 | **Light / dark** theme | Token-based palettes, pre-paint script, contrast test | Sprint 4; Sprint 5 isolated build (no flash); Sprint 6 real runtime: authenticated pages in both themes, mobile 360/390 | Local: verified · Hosted: open |

## 3. Defect found and fixed in Sprint 6

The header **language/theme switches** and **back links** used CSS Modules. The project's Turbopack rule (`next.config.ts`) processes every `*.css` file as plain CSS, so in the real Next.js build these elements rendered `class="undefined"`: unstyled stacked text, and a back arrow pointing the wrong way. The mocked Vite harness resolves CSS Modules normally, so earlier sprints could not see it. Both components now use prefixed global classes, and `tests/css-scoping-guard.test.ts` prevents a recurrence. The fix was confirmed in the real runtime.

## 4. Known limitations to state during the Capstone presentation

- **Hosted acceptance not done** for Phase 9. The release needs staging and owner approvals.
- **English text unreviewed.** Instruments remain Indonesian only.
- **Chatbot sharing is not part of the accepted scope.** It is off by default in the code, and the last documented owner decision (Phase 8B.1) postponed it. Whether it is enabled on the hosted site has **not been verified** in Phase 9 and needs an operator read-back. The panel shows its terms and status, and offers granting only when sharing is configured on. The external chatbot is a separate system.
- **Consultation check-in and chat** depend on institutional policy configuration in hosted environments.
- Without JavaScript, the theme stays light, and the outer `<html lang>` starts as Indonesian until the page script runs. The page content itself carries the correct language.
- Both language catalogs ship to every page (117 KB, 34 KB gzip). This is acceptable for release; per-locale loading is an optional later optimisation.
- No self-service password reset. Psychologist accounts and roles are provisioned only by the operator.
