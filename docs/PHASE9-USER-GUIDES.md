# WellBeing Hub — User Guides (Phase 9)

Short guides for the three roles, describing the features that exist on the Phase 9 release candidate (branch `feat/phase9-sprint6-final-acceptance`). Features that depend on configuration or institutional approval are marked. This guide does not claim that any feature has been accepted on the hosted site; see `PHASE9-SPRINT6-FINAL-ACCEPTANCE.md`.

**For every role.** Each page header has a language switch (**ID / EN**) and a theme switch (**Terang / Gelap**, Light / Dark). Your choice is saved in this browser only. It never changes what you are allowed to see. Switching keeps unsaved work on the page, such as a selected answer, a profile edit, a chosen slot or a chat draft. The questionnaires, the processing consent statement and the chatbot disclosures always stay in their approved Indonesian wording. English texts have not yet been reviewed by the institution.

WellBeing Hub is not an emergency service. In immediate danger, contact local emergency services or the nearest emergency department.

---

## 1. Participant (student or lecturer)

**Sign up and sign in**
1. Register at `/auth/register` with your university email and NIM/NIP. Confirm your email from the link you receive, then sign in at `/auth/login`. If the confirmation email is missing, enter your email on the sign-in page and choose *resend confirmation*.
2. Self-service password reset is not available. Contact the account administrator through your usual institutional channel.

**Take an assessment**
1. **Dashboard** shows how many assessments you have left in the current academic period.
2. Open **Assessment**, read the introduction and tick the processing consent to start. An unfinished assessment shows **Continue assessment** instead.
3. Each instrument (DASS-21, then WEMWBS) has its own short introduction. WEMWBS opens only after all 21 DASS-21 answers are saved.
4. Choosing an answer saves it. Wait for the saved confirmation before moving on. **Save & continue** moves to the next question; **Previous** goes back. **Save & continue later** returns you to the dashboard, and you can resume from there, even after closing the browser.
5. If a save fails, your choice stays on screen with a retry message. If the assessment changed in another tab, reload before continuing.
6. **Review all answers** lists all 35 answers. Change any of them, then choose **Submit & see results**.

**Results and history**
- The results page shows your DASS-21 scores and categories and your WEMWBS total, with an explanation. These results are not a diagnosis.
- **History** keeps every completed assessment. A completed assessment cannot be changed, and reopening its results never resubmits it.
- *Optional: share with the chatbot.* The results page shows the chatbot permission panel and its terms. Granting new permission works only when the institution has approved and switched on chatbot sharing. It is off by default in the code, and the owner has postponed it. If it is off, the panel says so, and the status and withdrawal of any earlier permission remain available.

**Psychologists and appointments**
1. **Psychologists** lists the available psychologists, with filters. Open a profile to see their schedule; **Back** returns to the list with your filters.
2. Booking needs your latest completed assessment and its web report. Pick a slot and tick the report-sharing consent. The appointment then waits for the psychologist's approval.
3. **Appointments** shows upcoming and past appointments. You can cancel up to 24 hours before the session. To reschedule, cancel and book again.
4. Consultation check-in, session start and chat follow the session status and service hours. In the hosted service, **interactive consultation depends on the institution's consultation policy** and may show as not yet enabled.

**Consent and privacy**
- **Consent & privacy** lists your report permissions. Withdrawing a permission does not cancel an appointment. Psychologist report sharing and chatbot sharing are separate permissions.

---

## 2. Psychologist

Psychologist accounts are created by the operator; there is no self-registration.

1. Sign in at `/auth/login`. You land on **Ringkasan** (overview) at `/psychologist/dashboard`.
2. **Profil saya** (`/psychologist/profile`) holds the professional profile that participants see in the directory. Save to publish changes. A confirmation appears when the save succeeds, and a retry option appears if it fails. Leaving the page with unsaved changes asks you to confirm.
3. **Ketersediaan** (availability): add or remove morning and afternoon sessions per date. Booked slots cannot be removed.
4. **Janji & laporan bersama** (appointments and shared reports):
   - Pending requests can be **accepted** or **declined**.
   - A confirmed appointment can be **cancelled** before it starts, with a reason.
   - The **Upcoming / History / All** filters and **Reload appointments** keep the list current.
   - A participant's web report opens only while their report-sharing consent for you is valid. Without it, access is refused.
5. **Ruang konsultasi** (consultation room): check in, start, chat and end a session when it is due, if the consultation policy is enabled for your deployment. When a session ends, it stays in the consultation history, but its chat closes for both sides. No new messages can be sent, and earlier messages cannot be reopened, because access after the session awaits institutional policy.
6. You only see your own appointments, reports and conversations.

---

## 3. Super Admin

1. Sign in at `/auth/login`. You land on `/admin/dashboard`.
2. **Overview** shows operational totals: users, assessments, appointments and consultations.
3. **Users**: search, filter and page through accounts; open details; activate or deactivate an account. An account with active work (for example, an upcoming appointment) is protected from deactivation.
4. **Psychologists**: monitor psychologist accounts and activity.
5. **Academic periods**: create and manage periods and their assessment quota.
6. **Appointments**: monitor appointment and consultation status.
7. **Audit log**: review recorded administrative events.
8. The Super Admin **cannot** read individual questionnaire answers, clinical scores, reports or private consultation messages, and cannot create psychologist accounts or assign roles. Those stay with the operator.
