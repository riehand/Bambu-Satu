# Phase 9 — English Translation Review Package

Status: **prepared for review, not approved.** No English text in WellBeing Hub has institutional or owner approval. This package lists the sensitive interface texts from Sprints 4 and 5 so that reviewers can compare each English translation with its Indonesian reference. Prepared on 14 December 2026, Sprint 6 (P9-08), branch `feat/phase9-sprint6-final-acceptance`.

## What this package covers and what it does not

- **Covered (90 entries):** safety and emergency information, processing-consent references, psychologist report-sharing consent, chatbot consent framing, clinical explanations of results and instruments, the consultation policy notice, privacy texts and help texts. The rows below are generated from the live catalogs (`src/lib/i18n/messages/*.ts`), so they quote the current text exactly. `‹…›` marks a value inserted at run time, such as a psychologist's name or a number of days.
- **Not translated and out of scope:** the DASS-21 and WEMWBS items, instructions and response options; the processing consent statement; and the authoritative chatbot disclosures and consent statement. In the English interface these stay in their approved Indonesian wording with `lang="id"`. Rows that say *Indonesian interface uses the official text directly* belong to the English notices that explain this.
- Ordinary navigation and button labels are not listed. They carry no clinical, safety, privacy or consent meaning, and the catalog type system already keeps them in step between the two languages.

## How to review

1. Compare the **English** column with the **Indonesian** reference for meaning, not word for word. The Indonesian text is authoritative.
2. Record a decision for each row: *Approved*, *Approved with change* (give the wording), or *Rejected*. The *Status* column starts at *Belum ditinjau* (not reviewed).
3. Pay particular attention to these categories:
   - **Safety:** does the text keep the meaning that this is not an emergency service?
   - **Clinical explanation:** does it avoid diagnostic claims?
   - **Consent:** does it describe exactly what is shared, with whom, for how long, and how to withdraw?
4. Wording changes go back to the development team as catalog edits. Any change to Indonesian text, approved notices, instruments or scoring is out of scope for translation review.

## Approvals that gate the release

| Gate | Owner | Required before | State |
|---|---|---|---|
| TR-1 | Institution / clinical lead | Showing English safety and clinical-explanation text to users (rows marked *Safety* and *Clinical explanation*) | Open |
| TR-2 | Institution / data-protection owner | English consent and privacy text (*Consent* and *Privacy* categories) | Open |
| TR-3 | Project owner | Ordinary help text (*Ordinary UI / help*) | Open |
| TR-4 | Institution | Any decision to publish an approved English version of DASS-21 or WEMWBS. None exists; the instruments stay in Indonesian. | Not requested |

Until TR-1 and TR-2 are closed, there are two options. Release with the English option labelled as unreviewed, or keep the release Indonesian-only, which needs a small, separately approved change to hide the language switch. This is an owner decision; see `docs/PHASE9-RELEASE-CHECKLIST.md`.

## Entries

### Safety

| # | Source file / key | Context | Indonesian (reference) | English (current UI) | Status |
|---|---|---|---|---|---|
| T001 | `common.ts` `emergency` | Emergency / urgent-help information | Layanan ini bukan layanan darurat. Jika Anda berada dalam bahaya langsung, hubungi layanan darurat setempat atau datangi IGD terdekat. | This is not an emergency service. If you are in immediate danger, contact your local emergency services or go to the nearest emergency department. | Belum ditinjau |
| T002 | `public.ts` `faq.items` | Emergency / urgent-help information | Apakah asesmen merupakan diagnosis? / Tidak. Hasil menggambarkan jawaban Anda dan dapat mendukung refleksi atau percakapan dengan profesional. Hasil bukan diagnosis. / Siapa yang dapat melihat hasil saya? / Hasil Anda pribadi. Psikolog hanya dapat mengakses laporan dengan izin khusus Anda. Izin dapat dicabut melalui Persetujuan & privasi. / Apakah saya harus menggunakan pendamping AI? / Tidak. Berbagi data AI tetap nonaktif. Integrasi ini menunggu persetujuan institusi. / Bisakah saya menjeda asesmen? / Bisa. Tunggu konfirmasi tersimpan, lalu gunakan Simpan & lanjutkan nanti. Anda dapat kembali melalui akun yang sama. / Bagaimana jika saya membutuhkan bantuan mendesak? / Ini bukan layanan darurat. Jika ada bahaya langsung, hubungi layanan darurat setempat atau IGD terdekat. | Is the assessment a diagnosis? / No. The results describe your answers and can support reflection or a conversation with a professional. They are not a diagnosis. / Who can see my results? / Your results are private. A psychologist can only access a report with your specific permission, which you can withdraw in Consent & privacy. / Do I have to use the AI companion? / No. AI data sharing remains switched off. This integration is awaiting institutional approval. / Can I pause the assessment? / Yes. Wait for the saved confirmation, then use Save & continue later. You can come back with the same account. / What if I need urgent help? / This is not an emergency service. If someone is in immediate danger, contact your local emergency services or the nearest emergency department. | Belum ditinjau |
| T003 | `public.ts` `footer.legal` | Emergency / urgent-help information | © 2026 WellBeing Hub · Bukan layanan darurat. Untuk kebutuhan mendesak, hubungi layanan darurat setempat atau IGD terdekat. | © 2026 WellBeing Hub · Not an emergency service. For urgent needs, contact your local emergency services or the nearest emergency department. | Belum ditinjau |
| T004 | `public.ts` `help.terms` | Emergency / urgent-help information | Hasil asesmen bukan diagnosis. Layanan ini bukan layanan darurat. Ketentuan layanan institusional final masih menunggu persetujuan pengelola WellBeing Hub. | Assessment results are not a diagnosis. This is not an emergency service. The final institutional terms of service are still awaiting approval from the WellBeing Hub administrators. | Belum ditinjau |

### Consent (processing)

| # | Source file / key | Context | Indonesian (reference) | English (current UI) | Status |
|---|---|---|---|---|---|
| T005 | `assessment.ts` `approvedLanguage` | Assessment introduction / questionnaire | _(none: the Indonesian interface uses the official text directly)_ | The questionnaire items, instructions and answer options are shown in their approved Indonesian version. An approved English version is not available. | Belum ditinjau |
| T006 | `assessment.ts` `codes.PROCESSING_CONSENT_REQUIRED` | Assessment introduction / questionnaire | Persetujuan pemrosesan diperlukan. | Processing consent is required. | Belum ditinjau |
| T007 | `assessment.ts` `consentLanguage` | Assessment introduction / questionnaire | _(none: the Indonesian interface uses the official text directly)_ | This consent statement is shown in its approved Indonesian wording. Ticking the box means you agree to this statement. | Belum ditinjau |
| T008 | `assessment.ts` `intro.consentScope` | Assessment introduction / questionnaire | Persetujuan ini tidak mencakup berbagi hasil dengan psikolog atau layanan AI eksternal. | This consent does not cover sharing results with a psychologist or an external AI service. | Belum ditinjau |
| T009 | `assessment.ts` `intro.resumeNote` | Assessment introduction / questionnaire | Anda memiliki asesmen yang belum selesai. Persetujuan pemrosesan sudah tercatat saat sesi dimulai. | You have an unfinished assessment. Your processing consent was recorded when the session started. | Belum ditinjau |
| T010 | `assessment.ts` `results.consent` | Assessment introduction / questionnaire | Kelola persetujuan | Manage consent | Belum ditinjau |

### Consent (psychologist report)

| # | Source file / key | Context | Indonesian (reference) | English (current UI) | Status |
|---|---|---|---|---|---|
| T011 | `booking.ts` `availability.consent` | Booking and appointment report sharing | Saya setuju membagikan laporan asesmen terbaru yang selesai kepada ‹…› untuk konsultasi ini. Persetujuan ini khusus untuk laporan, psikolog, dan janji yang dibuat; dapat dicabut kapan saja. | I agree to share my latest completed assessment report with ‹…› for this consultation. This consent applies only to this report, psychologist and appointment, and can be withdrawn at any time. | Belum ditinjau |
| T012 | `booking.ts` `availability.reportDate` | Booking and appointment report sharing | Laporan: ‹…›. Slot dicadangkan setelah tersimpan; janji menunggu persetujuan psikolog. | Report: ‹…›. The slot is reserved once saved; the appointment then waits for the psychologist's approval. | Belum ditinjau |
| T013 | `booking.ts` `center.appointmentConsent` | Booking and appointment report sharing | Izin janji konsultasi | Appointment permission | Belum ditinjau |
| T014 | `booking.ts` `center.noConsents` | Booking and appointment report sharing | Belum ada izin laporan yang dicatat. | No report permissions have been recorded yet. | Belum ditinjau |
| T015 | `booking.ts` `center.noReport` | Booking and appointment report sharing | Laporan asesmen terbaru belum tersedia untuk dibagikan. Selesaikan asesmen yang tersedia; jika sudah selesai, hubungi pengelola layanan. | A latest assessment report isn't available to share yet. Complete the available assessment; if you already have, contact the service administrators. | Belum ditinjau |
| T016 | `booking.ts` `center.reconsent` | Booking and appointment report sharing | Saya setuju kembali membagikan laporan ini kepada ‹…› untuk janji ini. | I agree again to share this report with ‹…› for this appointment. | Belum ditinjau |
| T017 | `booking.ts` `center.reconsentAction` | Booking and appointment report sharing | Berikan persetujuan baru | Give new consent | Belum ditinjau |
| T018 | `booking.ts` `center.reconsented` | Booking and appointment report sharing | Persetujuan laporan baru telah dicatat. | The new report consent has been recorded. | Belum ditinjau |
| T019 | `booking.ts` `center.reconsentFailed` | Booking and appointment report sharing | Persetujuan baru belum dapat diberikan. | The new consent couldn't be given. | Belum ditinjau |
| T020 | `booking.ts` `center.standaloneConsent` | Booking and appointment report sharing | Saya setuju membagikan laporan asesmen terbaru secara mandiri kepada psikolog yang dipilih. Izin ini tidak terkait janji dan tetap berlaku sampai saya mencabutnya. | I agree to share my latest assessment report on a standalone basis with the selected psychologist. This permission isn't linked to an appointment and stays in effect until I withdraw it. | Belum ditinjau |

### Consent (chatbot)

| # | Source file / key | Context | Indonesian (reference) | English (current UI) | Status |
|---|---|---|---|---|---|
| T021 | `participant.ts` `chatbot.approvedWording` | Results page: optional chatbot sharing panel | _(none: the Indonesian interface uses the official text directly)_ | The chatbot disclosure and consent statement are shown in their approved Indonesian wording (policy chatbot-assessment-sharing-v1). Ticking the box means you agree to that statement. | Belum ditinjau |
| T022 | `participant.ts` `chatbot.disabled` | Results page: optional chatbot sharing panel | Pemberian izin baru dinonaktifkan. Status dan pencabutan izin tetap tersedia. Pengelola harus menyetujui penerima, pemrosesan, durasi, serta retensi sebelum membuka berbagi. Penghentian akses chatbot secara menyeluruh juga memerlukan penonaktifan kebijakan database oleh pengelola. | Granting new permission is switched off. Status and withdrawal remain available. The administrators must approve the recipient, processing, duration and retention before sharing opens. Fully stopping chatbot access also requires the administrators to disable the database policy. | Belum ditinjau |
| T023 | `participant.ts` `chatbot.durationLabel` | Results page: optional chatbot sharing panel | Durasi izin baru | Duration of new permission | Belum ditinjau |
| T024 | `participant.ts` `chatbot.durationValue` | Results page: optional chatbot sharing panel | ‹…› hari sejak pemberian izin. | ‹…› days from when it is given. | Belum ditinjau |
| T025 | `participant.ts` `chatbot.failed` | Results page: optional chatbot sharing panel | Status izin tidak dapat dikonfirmasi. Muat ulang status sebelum mencoba lagi. | The permission status couldn't be confirmed. Reload the status before trying again. | Belum ditinjau |
| T026 | `participant.ts` `chatbot.grant` | Results page: optional chatbot sharing panel | Izinkan chatbot membaca hasil asesmen ini | Allow the chatbot to read this assessment result | Belum ditinjau |
| T027 | `participant.ts` `chatbot.reference` | Results page: optional chatbot sharing panel | Referensi persetujuan | Approval reference | Belum ditinjau |
| T028 | `participant.ts` `chatbot.revoke` | Results page: optional chatbot sharing panel | Cabut izin | Withdraw permission | Belum ditinjau |
| T029 | `participant.ts` `chatbot.termsTitle` | Results page: optional chatbot sharing panel | Ketentuan izin | Permission terms | Belum ditinjau |

### Clinical explanation

| # | Source file / key | Context | Indonesian (reference) | English (current UI) | Status |
|---|---|---|---|---|---|
| T030 | `assessment.ts` `instrument.DASS21.fullName` | Instrument introductions | Depression Anxiety Stress Scales | Depression Anxiety Stress Scales | Belum ditinjau |
| T031 | `assessment.ts` `instrument.DASS21.heading` | Instrument introductions | Kenali perasaan Anda | Understanding how you feel | Belum ditinjau |
| T032 | `assessment.ts` `instrument.DASS21.lead` | Instrument introductions | Pada bagian ini, Anda akan menjawab pertanyaan mengenai pengalaman dan perasaan Anda selama satu minggu terakhir. | In this part, you'll answer questions about your experiences and feelings over the past week. | Belum ditinjau |
| T033 | `assessment.ts` `instrument.DASS21.note` | Instrument introductions | Hasil menggambarkan respons Anda, bukan diagnosis klinis. | Results describe your responses, not a clinical diagnosis. | Belum ditinjau |
| T034 | `assessment.ts` `instrument.DASS21.purpose` | Instrument introductions | DASS-21 membantu Anda merefleksikan gejala depresi, kecemasan, dan stres yang Anda alami. | The DASS-21 helps you reflect on symptoms of depression, anxiety and stress you have experienced. | Belum ditinjau |
| T035 | `assessment.ts` `instrument.dassIncomplete` | Instrument introductions | Masih ada ‹…› pertanyaan DASS-21 yang belum tersimpan. Lengkapi bagian tersebut sebelum mengirim asesmen. | ‹…› DASS-21 questions haven't been saved yet. Complete that part before submitting the assessment. | Belum ditinjau |
| T036 | `assessment.ts` `instrument.WEMWBS.fullName` | Instrument introductions | Warwick–Edinburgh Mental Wellbeing Scale | Warwick–Edinburgh Mental Wellbeing Scale | Belum ditinjau |
| T037 | `assessment.ts` `instrument.WEMWBS.lead` | Instrument introductions | Selanjutnya, Anda akan menjawab pertanyaan mengenai kesejahteraan dan pengalaman positif selama dua minggu terakhir. | Next, you'll answer questions about your wellbeing and positive experiences over the past two weeks. | Belum ditinjau |
| T038 | `assessment.ts` `instrument.WEMWBS.note` | Instrument introductions | Hasil menggambarkan respons Anda, bukan diagnosis klinis. Platform ini tidak memberikan kategori diagnosis untuk WEMWBS. | Results describe your responses, not a clinical diagnosis. This platform gives no diagnostic category for WEMWBS. | Belum ditinjau |
| T039 | `assessment.ts` `instrument.WEMWBS.purpose` | Instrument introductions | WEMWBS membantu Anda merefleksikan perasaan positif dan keseharian Anda. | The WEMWBS helps you reflect on positive feelings and your everyday life. | Belum ditinjau |
| T040 | `assessment.ts` `intro.dassHeading` | Instrument introductions | Perasaan Anda selama seminggu terakhir | How you have felt over the past week | Belum ditinjau |
| T041 | `assessment.ts` `intro.dassNote` | Instrument introductions | Hasil menggambarkan respons Anda, bukan diagnosis klinis. Skor setiap dimensi dikalikan dua untuk kategori standar. | Results describe your responses, not a clinical diagnosis. Each dimension score is multiplied by two for the standard categories. | Belum ditinjau |
| T042 | `assessment.ts` `intro.dassText` | Instrument introductions | Depression Anxiety Stress Scales membantu Anda merefleksikan gejala depresi, kecemasan, dan stres. Setiap jawaban menggunakan skala 0–3. | The Depression Anxiety Stress Scales help you reflect on symptoms of depression, anxiety and stress. Each answer uses a 0–3 scale. | Belum ditinjau |
| T043 | `assessment.ts` `intro.wemwbsHeading` | Instrument introductions | Kesejahteraan Anda selama dua minggu terakhir | Your wellbeing over the past two weeks | Belum ditinjau |
| T044 | `assessment.ts` `intro.wemwbsNote` | Instrument introductions | Skor total berada pada rentang 14–70. Platform ini tidak memberikan kategori diagnosis untuk WEMWBS. | The total score ranges from 14 to 70. This platform gives no diagnostic category for WEMWBS. | Belum ditinjau |
| T045 | `assessment.ts` `intro.wemwbsText` | Instrument introductions | Warwick–Edinburgh Mental Wellbeing Scale membantu Anda merefleksikan perasaan positif dan keseharian. Setiap jawaban menggunakan skala 1–5. | The Warwick–Edinburgh Mental Wellbeing Scale helps you reflect on positive feelings and everyday life. Each answer uses a 1–5 scale. | Belum ditinjau |
| T046 | `assessment.ts` `results.next` | Results page interpretation | Jika Anda khawatir dengan perasaan atau keseharian Anda, pertimbangkan berbicara dengan tenaga profesional yang berkualifikasi. Pilih psikolog secara mandiri atau simpan hasil ini untuk diri Anda. Pendamping AI belum diaktifkan. | If you're worried about how you feel or about your daily life, consider talking with a qualified professional. Choose a psychologist yourself or keep these results to yourself. The AI companion is not enabled. | Belum ditinjau |
| T047 | `assessment.ts` `results.nextTitle` | Results page interpretation | Langkah berikutnya, sesuai kebutuhan Anda | Next steps, as you need them | Belum ditinjau |
| T048 | `assessment.ts` `results.notDiagnosis` | Results page interpretation | Skor mentah setiap dimensi DASS-21 dikalikan dua untuk kategori standar. Kategori menggambarkan respons kuesioner, bukan kondisi yang terdiagnosis. WEMWBS memiliki rentang 14–70 tanpa kategori diagnosis. | Each DASS-21 raw dimension score is multiplied by two for the standard categories. Categories describe questionnaire responses, not a diagnosed condition. The WEMWBS ranges from 14 to 70 with no diagnostic category. | Belum ditinjau |
| T049 | `assessment.ts` `results.notDiagnosisTitle` | Results page interpretation | Hasil ini bukan diagnosis | These results are not a diagnosis | Belum ditinjau |
| T050 | `assessment.ts` `results.trendEmpty` | Results page interpretation | Grafik akan tersedia setelah ada setidaknya dua asesmen selesai. Tidak perlu terburu-buru. | The chart appears once you have at least two completed assessments. There's no need to rush. | Belum ditinjau |
| T051 | `assessment.ts` `results.trendMeta` | Results page interpretation | Total WEMWBS · Rentang 14–70 | WEMWBS total · Range 14–70 | Belum ditinjau |
| T052 | `assessment.ts` `results.trendNote` | Results page interpretation | Perubahan kecil bukan bukti perbaikan klinis. Pertimbangkan konteks setiap asesmen. | Small changes are not evidence of clinical improvement. Consider the context of each assessment. | Belum ditinjau |
| T053 | `assessment.ts` `results.understand` | Results page interpretation | Skor depresi, kecemasan, dan stres menggambarkan pengalaman yang Anda laporkan selama seminggu terakhir. Label “Normal” tidak berarti Anda tidak membutuhkan dukungan. | The depression, anxiety and stress scores describe what you reported over the past week. A “Normal” label doesn't mean you don't need support. | Belum ditinjau |
| T054 | `assessment.ts` `results.understandTitle` | Results page interpretation | Memahami check-in ini | Understanding this check-in | Belum ditinjau |
| T055 | `public.ts` `how.dass.text` | Landing page: instrument summaries | Mengeksplorasi gejala depresi, kecemasan, dan stres. | Explores symptoms of depression, anxiety and stress. | Belum ditinjau |
| T056 | `public.ts` `how.wemwbs.meta` | Landing page: instrument summaries | 14 pertanyaan · Dua minggu terakhir | 14 questions · Past two weeks | Belum ditinjau |
| T057 | `public.ts` `how.wemwbs.text` | Landing page: instrument summaries | Mengeksplorasi kesejahteraan mental positif pada skala 14 sampai 70. | Explores positive mental wellbeing on a scale of 14 to 70. | Belum ditinjau |

### Consultation policy

| # | Source file / key | Context | Indonesian (reference) | English (current UI) | Status |
|---|---|---|---|---|---|
| T058 | `services.ts` `codes.CONSULTATION_POLICY_PENDING` | Consultation room | Check-in dan mulai sesi menunggu persetujuan kebijakan institusi. | Check-in and session start are awaiting institutional policy approval. | Belum ditinjau |
| T059 | `services.ts` `consultation.devNotice` | Consultation room | Aturan check-in sementara untuk pengembangan; kebijakan institusi belum disetujui. | Temporary development check-in rules; institutional policy has not been approved. | Belum ditinjau |

### Privacy

| # | Source file / key | Context | Indonesian (reference) | English (current UI) | Status |
|---|---|---|---|---|---|
| T060 | `participant.ts` `privacy.aiNote` | Public / participant privacy pages | Anda tetap dapat menggunakan asesmen dan memilih psikolog tanpa pendamping AI. | You can still use the assessment and choose a psychologist without the AI companion. | Belum ditinjau |
| T061 | `participant.ts` `privacy.aiText` | Public / participant privacy pages | Integrasi AI eksternal masih menunggu persetujuan institusi. Berbagi data tetap nonaktif dan tidak ada laporan yang dikirim. | The external AI integration is still awaiting institutional approval. Data sharing remains switched off and no reports are sent. | Belum ditinjau |
| T062 | `participant.ts` `privacy.aiTitle` | Public / participant privacy pages | Ruang refleksi, sesuai pilihan Anda. | A space for reflection, on your terms. | Belum ditinjau |
| T063 | `participant.ts` `privacy.lead` | Public / participant privacy pages | Setiap izin memiliki tujuan terpisah. Anda dapat mencabut akses laporan kapan saja. | Each permission has its own purpose. You can withdraw report access at any time. | Belum ditinjau |
| T064 | `participant.ts` `privacy.notice` | Public / participant privacy pages | Mencabut izin laporan tidak membatalkan janji. Persetujuan baru selalu membutuhkan pilihan aktif Anda. | Withdrawing report permission doesn't cancel an appointment. New consent always needs your active choice. | Belum ditinjau |
| T065 | `participant.ts` `privacy.rights` | Public / participant privacy pages | Ekspor riwayat persetujuan, permintaan data, dan penghapusan akun belum tersedia melalui aplikasi; alur ini menunggu kebijakan pengelola WellBeing Hub. | Exporting consent history, data requests and account deletion aren't available in the app yet; these flows are awaiting WellBeing Hub administrator policy. | Belum ditinjau |
| T066 | `participant.ts` `privacy.rightsTitle` | Public / participant privacy pages | Hak dan pengelolaan data | Data rights and management | Belum ditinjau |
| T067 | `participant.ts` `privacy.title` | Public / participant privacy pages | Informasi Anda. Pilihan Anda. | Your information. Your choice. | Belum ditinjau |
| T068 | `public.ts` `privacy.ai.text` | Public / participant privacy pages | Berbagi dengan AI eksternal belum diaktifkan. Tidak ada hasil yang dikirim otomatis ke pendamping AI. | Sharing with an external AI has not been enabled. No results are sent automatically to the AI companion. | Belum ditinjau |
| T069 | `public.ts` `privacy.consent.action` | Public / participant privacy pages | Kelola persetujuan saya | Manage my consent | Belum ditinjau |
| T070 | `public.ts` `privacy.consent.text` | Public / participant privacy pages | Izin untuk janji konsultasi dan izin laporan mandiri merupakan izin terpisah. Mencabut izin tidak membatalkan janji. Izin janji juga berakhir sesuai batas sesi dan statusnya; izin mandiri berlaku sampai dicabut. | Permission for a consultation appointment and standalone report permission are separate. Withdrawing a permission does not cancel an appointment. Appointment permission also ends according to the session's limits and status; standalone permission lasts until you withdraw it. | Belum ditinjau |
| T071 | `public.ts` `privacy.consent.title` | Public / participant privacy pages | Persetujuan yang spesifik | Specific consent | Belum ditinjau |
| T072 | `public.ts` `privacy.lead` | Public / participant privacy pages | Penjelasan kontrol privasi yang tersedia di WellBeing Hub. | An explanation of the privacy controls available in WellBeing Hub. | Belum ditinjau |
| T073 | `public.ts` `privacy.policy` | Public / participant privacy pages | Kebijakan institusional tentang retensi, ekspor data, penghapusan akun, serta ketentuan layanan final masih menunggu persetujuan pengelola WellBeing Hub. Halaman ini menjelaskan kontrol aplikasi, bukan menggantikan kebijakan institusi. | Institutional policies on retention, data export, account deletion and the final terms of service are still awaiting approval from the WellBeing Hub administrators. This page explains the application's controls and does not replace institutional policy. | Belum ditinjau |
| T074 | `public.ts` `privacy.private.text` | Public / participant privacy pages | Asesmen dan laporan web hanya dapat diakses pemilik akun atau psikolog dengan izin laporan yang sesuai. Peran administrator tidak memberikan akses otomatis ke isi laporan. | Assessments and web reports can only be accessed by the account owner or a psychologist with the matching report permission. The administrator role does not give automatic access to report content. | Belum ditinjau |
| T075 | `public.ts` `privacy.private.title` | Public / participant privacy pages | Hasil pribadi secara default | Private results by default | Belum ditinjau |
| T076 | `public.ts` `privacy.title` | Public / participant privacy pages | Informasi Anda. Pilihan Anda. | Your information. Your choice. | Belum ditinjau |
| T077 | `public.ts` `trust.items` | Public / participant privacy pages | Laporan pribadi — Psikolog hanya dapat melihat laporan yang secara eksplisit Anda izinkan. / AI bersifat opsional — Berbagi ke AI tetap nonaktif sampai persyaratan institusi dan persetujuan terpisah terpenuhi. / Kendali yang jelas — Tinjau izin laporan dan cabut akses melalui Persetujuan & privasi. | Private reports — A psychologist can only see a report you have explicitly allowed. / AI is optional — Sharing with AI stays switched off until institutional requirements and a separate consent are in place. / Clear controls — Review report permissions and withdraw access in Consent & privacy. | Belum ditinjau |
| T078 | `public.ts` `trust.link` | Public / participant privacy pages | Baca kebijakan privasi | Read the privacy information | Belum ditinjau |
| T079 | `public.ts` `trust.text` | Public / participant privacy pages | Hasil Anda tetap milik Anda. Persetujuan bersifat khusus, jelas, dan dapat dicabut. | Your results belong to you. Consent is specific, clear and can be withdrawn. | Belum ditinjau |
| T080 | `public.ts` `trust.title` | Public / participant privacy pages | Dukungan dengan kendali tetap di tangan Anda. | Support that keeps you in control. | Belum ditinjau |

### Ordinary UI / help

| # | Source file / key | Context | Indonesian (reference) | English (current UI) | Status |
|---|---|---|---|---|---|
| T081 | `public.ts` `help.account.text` | Public help page | Masuk dengan email akun Anda. Jika belum dikonfirmasi, isi email di halaman login lalu pilih kirim ulang konfirmasi. Pemulihan password mandiri belum tersedia; hubungi pengelola akun melalui kanal institusi yang biasa Anda gunakan. | Sign in with your account email. If it isn't confirmed yet, enter your email on the sign-in page and choose to resend the confirmation. Self-service password recovery isn't available yet; contact the account administrator through your usual institutional channel. | Belum ditinjau |
| T082 | `public.ts` `help.assessment.text` | Public help page | Tunggu konfirmasi jawaban tersimpan sebelum meninggalkan asesmen. Anda dapat melanjutkan dari dashboard. Setelah submit, skor resmi muncul di hasil. Laporan web dapat dibuka kembali dari riwayat tanpa menunggu PDF. | Wait for the confirmation that your answers are saved before leaving an assessment. You can continue from the dashboard. After you submit, the official scores appear in your results. The web report can be reopened from your history without waiting for a PDF. | Belum ditinjau |
| T083 | `public.ts` `help.consultation.text` | Public help page | Pilih psikolog dan slot tersedia. Pemesanan membutuhkan laporan web dari asesmen terbaru yang selesai serta persetujuan berbagi laporan. Kelola izin dari menu Persetujuan & privasi. Gunakan tindakan yang tersedia pada janji Anda. Pembatalan, penjadwalan ulang, dan akses chat mengikuti status sesi serta batas waktu layanan. | Choose a psychologist and an available session. Booking needs a web report from your latest completed assessment and your consent to share it. Manage permissions in Consent & privacy. Use the actions shown on your appointment. Cancellation, rescheduling and chat access follow the session status and service time limits. | Belum ditinjau |
| T084 | `public.ts` `help.consultation.title` | Public help page | Konsultasi dan persetujuan | Consultations and consent | Belum ditinjau |
| T085 | `public.ts` `help.conversation.text` | Public help page | Anda dapat menuliskan hal yang ingin dibicarakan sebelum bertemu psikolog. Membagikan laporan adalah pilihan terpisah dari menceritakan pengalaman Anda. | You can write down what you'd like to talk about before meeting a psychologist. Sharing a report is a separate choice from telling your story. | Belum ditinjau |
| T086 | `public.ts` `help.lead` | Public help page | Panduan singkat menggunakan WellBeing Hub. | A short guide to using WellBeing Hub. | Belum ditinjau |
| T087 | `public.ts` `help.pause.text` | Public help page | Anda boleh mengambil jeda di tengah aktivitas. Pilih waktu dan tempat yang terasa nyaman untuk kembali melakukan refleksi. | You can take a break in the middle of an activity. Choose a time and place that feels comfortable to come back and reflect. | Belum ditinjau |
| T088 | `public.ts` `help.privacyLink` | Public help page | Pelajari kontrol privasi | Learn about privacy controls | Belum ditinjau |
| T089 | `public.ts` `help.rest.text` | Public help page | Tidak perlu terburu-buru menyelesaikan check-in. Jawaban yang berhasil disimpan dapat dilanjutkan saat Anda siap. | There's no need to rush your check-in. Saved answers can be continued whenever you're ready. | Belum ditinjau |
| T090 | `public.ts` `help.title` | Public help page | Ruang untuk bertanya. | A place to ask questions. | Belum ditinjau |
