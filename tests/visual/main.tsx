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
import { syntheticQuestionSet, fixtureId } from "../fixtures/assessment";
import "@/app/participant/participant.css";
import "@/app/psychologist/psychologist.css";
import "./reset.css";
const query=new URLSearchParams(location.search), view=query.get("view")??"dashboard", state=query.get("state")??"empty";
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
let content;
if(view==="back-navigation") content=<main><BackLink target="home"/><BackLink target="login"/><BackLink target="participant"/><BackLink target="history"/><BackLink target="directory"/><BackLink target="psychologist"/></main>;
else if(view==="chatbot-consent") content=<ChatbotConsentConnected sessionId={fixtureId(300)} reportId={fixtureId(800)} sharingEnabled={state==="approved-synthetic"} notice={state==="approved-synthetic"?{policyVersion:"chatbot-assessment-sharing-v1",approvalReference:"LOCAL SYNTHETIC FIXTURE ONLY",recipient:"Synthetic test recipient",processingScope:"Synthetic test only",durationSeconds:2592000,retention:"Synthetic notice, not approval",withdrawal:"Per assessment"}:null}/>;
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
else if(view==="results") content=<ResultsView sessionId={fixtureId(300)} completedAt="2026-10-23T03:24:00Z" reportId={fixtureId(800)} scores={scores} history={history}/>;
else if(view==="history") content=<HistoryList history={state==="populated"?history:[]}/>;
else content=<DashboardView fullName="Peserta Uji Sintetis" quota={unavailable?null:quota} quotaError={unavailable} history={state==="populated"?history:[]} historyError={null}/>;
createRoot(document.getElementById("root")!).render(<>{view==="admin"?<div className="admin-page">{content}</div>:view==="availability-editor"?<main className="ph-dashboard">{content}</main>:<ParticipantShell fullName="Peserta Uji Sintetis" userType="STUDENT">{content}</ParticipantShell>}<div className="fixture-label">FIXTURE SINTETIS · BUKAN DATA PENGGUNA</div></>);
