
import { hasValidWebScores } from "@/lib/reports/web-readiness";
import { Suspense } from "react";
import Loading from "@/app/participant/loading";
import { notFound, redirect } from "next/navigation";
import { requirePageRole } from "@/lib/auth/session";
import { getAssessmentHistory, getSession } from "@/lib/assessment/service";
import { loadAssessmentData } from "@/lib/assessment/page-data";
import { sessionIdSchema } from "@/lib/validations/assessment";
import { ResultsView } from "@/components/participant/results";
import { RequestRecovery } from "@/components/participant/request-recovery";
import { DataError } from "@/components/participant/ui";
import { ChatbotConsentConnected } from "@/components/participant/chatbot-consent-connected";
import { chatbotSharingEnabled, chatbotApprovedNotice } from "@/lib/integrations/chatbot/consent-runtime";

async function ResultsPageContent({
  params,
}: {
  params: Promise<{ sessionId: string }>;
}) {
  const profile = await requirePageRole("PARTICIPANT");
  const id = sessionIdSchema.safeParse((await params).sessionId);

  if (!id.success) notFound();

  const loaded = await loadAssessmentData(async () => {
    const session = await getSession(id.data, profile.id);

    if (session.status !== "COMPLETED") {
      redirect(`/participant/assessment/${id.data}`);
    }

    return {
      session,
      history: await getAssessmentHistory(profile.id),
    };
  });

  if (!loaded.data) {
    return <RequestRecovery />;
  }

  const { session, history } = loaded.data;

  if (
    !hasValidWebScores(session.score) ||
    !session.completedAt ||
    !session.report
  ) {
    return (
      <DataError message="Hasil untuk sesi ini belum tersedia." />
    );
  }

  return (
    <>
      <ResultsView
        sessionId={session.id}
        completedAt={session.completedAt.toISOString()}
        reportId={session.report.id}
        scores={session.score}
        history={history}
      />

      <div className="mt-6">
          <ChatbotConsentConnected
            sessionId={session.id}
            reportId={session.report.id}
            sharingEnabled={chatbotSharingEnabled()}
            notice={chatbotApprovedNotice()}
          />
      </div>
    </>
  );
}

export default function ResultsPage(props: {
  params: Promise<{ sessionId: string }>;
}) {
  return (
    <Suspense fallback={<Loading />}>
      <ResultsPageContent {...props} />
    </Suspense>
  );
}
