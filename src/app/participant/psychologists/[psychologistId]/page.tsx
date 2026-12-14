import { Suspense } from "react";
import { LoadingView } from "@/components/loading-view";
import { notFound } from "next/navigation";
import { requirePageRole, withApplicationDatabase } from "@/lib/auth/session";
import { getPsychologistById } from "@/lib/psychologist/service";
import { psychologistIdSchema } from "@/lib/validations/psychologist";
import { jakartaDate } from "@/lib/psychologist/availability-config";
import { parseDirectoryState } from "@/lib/psychologist/directory-state";
import { PsychologistDetailUnavailable, PsychologistDetailView } from "@/components/participant/psychologist-directory";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

async function PsychologistDetailContent({ params, searchParams }: { params: Promise<{ psychologistId: string }>; searchParams: SearchParams }) {
  await requirePageRole("PARTICIPANT");
  const { psychologistId } = await params;
  // Directory filters travel with the detail URL, so refresh and direct entry keep them.
  const state = parseDirectoryState(await searchParams);
  const parsedId = psychologistIdSchema.safeParse(psychologistId);
  if (!parsedId.success) notFound();
  let psychologist;
  try { psychologist = await withApplicationDatabase(() => getPsychologistById(parsedId.data)); }
  catch { return <PsychologistDetailUnavailable state={state}/>; }
  if (!psychologist) notFound();
  return <PsychologistDetailView psychologist={psychologist} state={state} today={jakartaDate()}/>;
}

export default function PsychologistDetail(props: { params: Promise<{ psychologistId: string }>; searchParams: SearchParams }) { return <Suspense fallback={<LoadingView/>}><PsychologistDetailContent {...props}/></Suspense>; }
