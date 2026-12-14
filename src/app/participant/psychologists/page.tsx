import { Suspense } from "react";
import { LoadingView } from "@/components/loading-view";
import { AuthError, requirePageRole, withApplicationDatabase } from "@/lib/auth/session";
import { databaseTransaction, gatewayMode } from "@/lib/dal/context";
import { redirect, unstable_rethrow } from "next/navigation";
import { connection } from "next/server";
import { listPsychologists } from "@/lib/psychologist/service";
import { parseDirectoryState } from "@/lib/psychologist/directory-state";
import { PsychologistDirectoryUnavailable, PsychologistDirectoryView } from "@/components/participant/psychologist-directory";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

async function PsychologistsDirectoryContent({ searchParams }: { searchParams: SearchParams }) {
  await connection();
  // Only validated page/focus/language survive; unknown parameters are ignored.
  const state = parseDirectoryState(await searchParams);
  let result;
  try {
    const load = async () => {
      await requirePageRole("PARTICIPANT");
      return listPsychologists({ page: state.page, limit: 20, focus: state.focus, language: state.language });
    };
    result = await withApplicationDatabase(() => gatewayMode()
      ? databaseTransaction(() => load())
      : load());
  } catch (error) {
    unstable_rethrow(error);
    if (error instanceof AuthError) redirect(`/auth/login?reason=${error.reason}`);
    return <PsychologistDirectoryUnavailable/>;
  }
  return <PsychologistDirectoryView state={state} result={result}/>;
}

export default function PsychologistsDirectory(props: { searchParams: SearchParams }) { return <Suspense fallback={<LoadingView/>}><PsychologistsDirectoryContent {...props}/></Suspense>; }
