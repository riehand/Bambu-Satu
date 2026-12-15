import { Suspense } from "react";
import Loading from "@/app/participant/loading";
import { requirePageRole } from "@/lib/auth/session";
import { getAssessmentHistory } from "@/lib/assessment/service";
import { loadAssessmentData } from "@/lib/assessment/page-data";
import { HistoryPageView } from "@/components/participant/pages";
async function HistoryPageContent() {
  const profile = await requirePageRole("PARTICIPANT");
  const loaded = await loadAssessmentData(() => getAssessmentHistory(profile.id));
  return <HistoryPageView history={loaded.data} error={loaded.error} code={loaded.code}/>;
}

export default function HistoryPage() {
  return <Suspense fallback={<Loading/>}><HistoryPageContent/></Suspense>;
}