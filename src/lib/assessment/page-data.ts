import "server-only";
import { unstable_rethrow } from "next/navigation";
import { publicAssessmentError } from "./http";
import { withApplicationDatabase } from "@/lib/auth/session";

export async function loadAssessmentData<T>(load: () => Promise<T>): Promise<{ data: T; error: null; code?: undefined } | { data: null; error: string; code: string }> {
  // Each Server Component executes independently of its layout. Keep all reads
  // in this loader inside a verified request, including parallel/nested reads.
  try { return { data: await withApplicationDatabase(load), error: null }; }
  // The stable code lets the interface choose localized copy; the message stays the curated Indonesian text.
  catch (error) { unstable_rethrow(error); const safe = publicAssessmentError(error); return { data: null, error: safe.message, code: safe.code }; }
}
