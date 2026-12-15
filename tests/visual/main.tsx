// This Vite-only harness is outside src/app and is never served by Next.js.
// No authentication bypass, Supabase connection or production fixture route.
import { BackLink } from "@/components/back-navigation";
import { ChatbotConsentConnected } from "@/components/participant/chatbot-consent-connected";
import { RequestRecovery } from "@/components/participant/request-recovery";
import { createRoot } from "react-dom/client";
import { ParticipantShell } from "@/components/participant/shell";
import { DashboardView } from "@/components/participant/dashboard";
import { Introduction } from "@/components/participant/introduction";
import { Questionnaire } from "@/components/participant/questionnaire";
import { ResultsView } from "@/components/participant/results";
import { HistoryList } from "@/components/participant/ui";
import { AppointmentCenter } from "@/components/participant/appointment-center";
import { PsychologistAvailability } from "@/components/participant/psychologist-availability";
import { PsychologistAvailabilityEditor } from "@/components/psychologist/availability-editor";
import { ReportDownloadFixture } from "./report-download-fixture";
import { PsychologistAppointmentList } from "@/components/psychologist/appointment-list";
import { ConsultationDashboard } from "@/components/consultations/dashboard";
import { AdminConsole } from "@/components/admin/console";
import Loading from "@/app/participant/loading";
import { PsychologistDetailUnavailable, PsychologistDetailView, PsychologistDirectoryUnavailable, PsychologistDirectoryView, type PublicPsychologist } from "@/components/participant/psychologist-directory";
import { PsychologistProfileView } from "@/components/psychologist/profile-view";
import { PsychologistDashboardView } from "@/components/psychologist/dashboard-view";
import { parseDirectoryState } from "@/lib/psychologist/directory-state";
import { syntheticQuestionSet, fixtureId } from "../fixtures/assessment";
import { PreferenceProvider } from "@/components/preferences/preference-provider";
import { LandingView } from "@/components/public/landing-view";
import { HelpView, PrivacyView } from "@/components/public/info-pages";
import { AdminHeader } from "@/components/admin/admin-header";
import LoginPage from "@/app/auth/login/page";
import RegisterPage from "@/app/auth/register/page";
import { LOCALE_COOKIE, THEME_COOKIE, parseLocale, parseTheme } from "@/lib/preferences";
import "@/app/tokens.css";
import "@/app/participant/participant.css";
import "@/app/psychologist/psychologist.css";
import "./reset.css";
const query=new URLSearchParams(location.search), view=query.get("view")??"dashboard", state=query.get("state")??"empty";
const syntheticChatbotNotice={policyVersion:"chatbot-assessment-sharing-v1",approvalReference:"LOCAL SYNTHETIC FIXTURE ONLY",recipient:"Synthetic test recipient",processingScope:"Synthetic test only",durationSeconds:2592000,retention:"Synthetic notice, not approval",withdrawal:"Per assessment"} as const;
const set=syntheticQuestionSet();
const quota={academicPeriod:{id:fixtureId(400),name:"Periode sintetis untuk pengujian"},limit:3,
  completed:state==="exhausted"?3:state==="populated"?2:0,remaining:state==="exhausted"?0:state==="populated"?1:3,
  inProgressSessionId:state==="in-progress"?fixtureId(300):null,
  inProgress:state==="in-progress"?{answered:23,total:35,updatedAt:"2026-10-24T03:24:00Z"}:null,
  availability:state==="content-unavailable"?{code:"INSTRUMENT_CONTENT_UNAVAILABLE",message:"Materi asesmen masih dalam proses persetujuan. Silakan kembali nanti."}:null};
const scores={depressionScore:8,depressionCategory:"NORMAL" as const,anxietyScore:10,anxietyCategory:"MODERATE" as const,stressScore:18,stressCategory:"MILD" as const,wemwbsScore:49};
const history=[0,1,2].map(i=>({assessmentSessionId:fixtureId(300+i),completedAt:`2026-10-${23-i}T03:24:00Z`,reportId:fixtureId(800+i),scores:{...scores,wemwbsScore:49-i*3}}));
// Synthetic answer sets for each instrument boundary (Phase 9 Sprint 2). Index = question position.
const pick=(indexes:number[])=>indexes.map(i=>({questionId:set.questions[i].id,answerValue:1}));
const range=(from:number,to:number)=>Array.from({length:to-from},(_,i)=>from+i);
const boundary:Record<string,number[]>={
  wemwbs:range(0,21), review:range(0,35), saved:[0],
  "dass-last":range(0,20), // Q1–Q20 saved, Q21 pending
  "dass-gap":range(0,21).filter(i=>i!==4), // 20 DASS answers, Q5 missing
  "dass-gap-last":range(0,20).filter(i=>i!==4), // Q5 and Q21 missing
  "wemwbs-partial":range(0,24), // DASS complete + 3 WEMWBS
  "wemwbs-only":[21,22], // no DASS answers
  "review-gap":range(0,35).filter(i=>i!==4), // everything except Q5
};
const answers=pick(boundary[state]??[]);
const persisted=JSON.parse(sessionStorage.getItem("synthetic-answers")??"null") as typeof answers|null;
const unavailable=state==="unavailable"?"Belum ada periode akademik aktif. Asesmen belum tersedia.":null;
// Phase 9 Sprint 3: synthetic directory served at the real paths so links, refresh and
// direct entry behave like the app. Filtering mirrors the server (exact term, active only).
const directoryPath=/^\/participant\/psychologists\/?$/.test(location.pathname), detailMatch=location.pathname.match(/^\/participant\/psychologists\/([^/]+)$/);
const syntheticPsychologists:PublicPsychologist[]=Array.from({length:45},(_,i)=>({id:fixtureId(1000+i),fullName:`Psikolog Sintetis ${String(i+1).padStart(2,"0")}`,
  professionalTitle:i%3===2?null:"Psikolog",qualification:i%3===2?null:"Psikolog Klinis (fixture)",education:i===0?"Pendidikan fixture sintetis":null,
  shortBio:i%3===2?null:"Ringkasan profil fixture sintetis.",areasOfFocus:i%2===0?["Stres","Kecemasan"]:["Kecemasan"],
  consultationMethod:i===0?"Daring (fixture)":null,consultationLocation:null,languages:i%4===0?["Indonesia","Inggris"]:["Indonesia"]}));
const directoryState=parseDirectoryState(new URLSearchParams(location.search));
const directoryFixture=query.get("fixture");
// Phase 9 Sprint 4: public, auth and full admin pages. Tailwind (globals.css) loads only for these views.
const standalone=["landing","help","public-privacy","login","register"].includes(view);
// Phase 9 Sprint 5: the root layout loads globals.css (Tailwind and base styles) for every
// route, so the harness does too; landing and auth styles stay limited to their pages.
await import("@/app/globals.css");
if(standalone) await Promise.all([import("@/app/landing.css"),import("@/app/auth/auth.css")]);
let content;
if(directoryPath){
  const matching=syntheticPsychologists.filter(p=>(!directoryState.focus||p.areasOfFocus.includes(directoryState.focus))&&(!directoryState.language||p.languages.includes(directoryState.language)));
  content=directoryFixture==="unavailable"?<PsychologistDirectoryUnavailable/>:<PsychologistDirectoryView state={directoryState} result={{items:matching.slice((directoryState.page-1)*20,directoryState.page*20),total:matching.length,limit:20}}/>;
}
else if(detailMatch){
  const found=syntheticPsychologists.find(p=>p.id===detailMatch[1]);
  content=directoryFixture==="unavailable"?<PsychologistDetailUnavailable state={directoryState}/>:found?<PsychologistDetailView psychologist={found} state={directoryState} today="2030-01-01"/>:<main><h1>404 fixture</h1></main>;
}
else if(view==="psychologist-profile"){
  const profile=state==="empty"?null:state==="complete"?{professionalTitle:"Psikolog",qualification:"Psikolog Klinis (fixture)",education:"Pendidikan fixture sintetis",shortBio:"Ringkasan profil fixture sintetis.",areasOfFocus:["Stres","Kecemasan"],consultationMethod:"Daring (fixture)",consultationLocation:"Lokasi umum fixture",languages:["Indonesia"]}
    :{professionalTitle:"Psikolog",qualification:null,education:null,shortBio:"Ringkasan profil fixture sintetis.",areasOfFocus:["Stres"],consultationMethod:null,consultationLocation:null,languages:["Indonesia"]};
  // Harness-only stand-in for the server: a mocked PATCH response may store its echo here.
  const persistedProfile=JSON.parse(sessionStorage.getItem("synthetic-profile")??"null") as typeof profile;
  content=<PsychologistProfileView fullName="Psikolog Uji Sintetis" profile={persistedProfile??profile} unavailable={state==="unavailable"}/>;
}
else if(view==="landing") content=<LandingView/>;
else if(view==="help") content=<HelpView back={<BackLink target="home"/>}/>;
else if(view==="public-privacy") content=<PrivacyView back={<BackLink target="home"/>}/>;
else if(view==="login") content=<LoginPage/>;
else if(view==="register") content=<RegisterPage/>;
else if(view==="admin-full") content=<><AdminHeader fullName="Admin Uji Sintetis"/><AdminConsole today="2030-01-31" from="2030-01-01"/></>;
else if(view==="psychologist-dashboard") content=<PsychologistDashboardView fullName="Psikolog Uji Sintetis" today="2030-01-01"/>;
else if(view==="back-navigation") content=<main><BackLink target="home"/><BackLink target="login"/><BackLink target="participant"/><BackLink target="history"/><BackLink target="directory"/><BackLink target="psychologist"/></main>;
else if(view==="chatbot-consent") content=<ChatbotConsentConnected sessionId={fixtureId(300)} reportId={fixtureId(800)} sharingEnabled={state==="approved-synthetic"} notice={state==="approved-synthetic"?syntheticChatbotNotice:null}/>;
else if(view==="request-recovery") content=<RequestRecovery/>;
else if(view==="loading") content=<Loading/>;
else if(view==="admin") content=<AdminConsole today="2030-01-31" from="2030-01-01"/>;
else if(view==="consultations") content=<ConsultationDashboard role={query.get("role")==="psychologist"?"PSYCHOLOGIST":"PARTICIPANT"}/>;
else if(view==="report-download") content=<ReportDownloadFixture initiallyGenerated={state === "generated"}/>;
else if(view==="psychologist-appointments") content=<PsychologistAppointmentList/>;
else if(view==="availability") content=<PsychologistAvailability psychologistId={fixtureId(902)} psychologistName="Psikolog Uji Sintetis" today={query.get("today")??"2030-01-01"}/>;
else if(view==="appointments") content=<AppointmentCenter/>;
else if(view==="privacy") content=<AppointmentCenter privacyOnly/>;
else if(view==="availability-editor") content=<PsychologistAvailabilityEditor today={query.get("today")??"2030-01-01"}/>;
else if(view==="introduction") content=<Introduction quota={unavailable?null:quota} error={unavailable}/>;
else if(view==="questionnaire") content=<Questionnaire sessionId={fixtureId(300)} initialRevision={Number(sessionStorage.getItem("synthetic-revision")??0)} initialAnswers={persisted??answers} questions={set.questions} dassInstructions={set.dassInstructions} wemwbsInstructions={set.wemwbsInstructions} dassOptions={set.dassOptions as {value:number;label:string}[]} wemwbsOptions={set.wemwbsOptions as {value:number;label:string}[]}/>;
// Phase 9 Sprint 5: the results page with the chatbot consent panel in its real place.
else if(view==="results") content=<ResultsView sessionId={fixtureId(300)} completedAt="2026-10-23T03:24:00Z" reportId={fixtureId(800)} scores={scores} history={history} followUp={query.get("consent")?<ChatbotConsentConnected sessionId={fixtureId(300)} reportId={fixtureId(800)} sharingEnabled={query.get("consent")==="approved-synthetic"} notice={query.get("consent")==="approved-synthetic"?syntheticChatbotNotice:null}/>:undefined}/>;
else if(view==="history") content=<HistoryList history={state==="populated"?history:[]}/>;
else content=<DashboardView fullName="Peserta Uji Sintetis" quota={unavailable?null:quota} quotaError={unavailable} history={state==="populated"?history:[]} historyError={null}/>;
// Phase 9 Sprint 4: the same validated preference cookies the server reads.
const cookie=(name:string)=>document.cookie.split("; ").find(part=>part.startsWith(`${name}=`))?.slice(name.length+1);
const initialLocale=parseLocale(cookie(LOCALE_COOKIE)), initialTheme=parseTheme(cookie(THEME_COOKIE));
document.documentElement.setAttribute("data-theme",initialTheme); document.documentElement.lang=initialLocale;
createRoot(document.getElementById("root")!).render(<PreferenceProvider initialLocale={initialLocale} initialTheme={initialTheme}>{standalone||view.startsWith("psychologist-") && view!=="psychologist-appointments"?content:view==="admin"||view==="admin-full"?<div className="admin-page">{content}</div>:view==="availability-editor"?<main className="ph-dashboard">{content}</main>:<ParticipantShell fullName="Peserta Uji Sintetis" userType="STUDENT">{content}</ParticipantShell>}<div className="fixture-label">FIXTURE SINTETIS · BUKAN DATA PENGGUNA</div></PreferenceProvider>);
