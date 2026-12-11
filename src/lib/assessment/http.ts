import "server-only";
import { reportFailure } from "@/lib/diagnostics";
import { gatewayMode, hasDatabaseRequest, databaseTransaction, DalError } from "@/lib/dal/context";
import { withApplicationDatabase } from "@/lib/auth/session";
import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { AuthError, requireApiRole } from "@/lib/auth/session";
import { isSameOrigin, privateHeaders } from "@/lib/auth/http";
import { AssessmentError } from "./errors";

export function publicAssessmentError(error: unknown) {
  if (error instanceof AssessmentError) return error;
  if (error instanceof DalError && error.code === "RESTRICTED_RUNTIME_REQUIRED") return new AssessmentError("ASSESSMENT_RUNTIME_UNAVAILABLE", "Layanan asesmen belum dikonfigurasi untuk lingkungan ini. Hubungi pengelola.", 503);
  if(error instanceof DalError && ["STALE_REVISION","FORBIDDEN"].includes(error.code))return new AssessmentError(error.code,"Permintaan asesmen tidak diizinkan.",error.code==="FORBIDDEN"?403:409);
  return new AssessmentError("ASSESSMENT_UNAVAILABLE", "Layanan asesmen belum dapat dimuat. Silakan coba lagi nanti.", 503);
}
export async function assessmentApi(work: (participantId: string) => Promise<unknown>, request?: Request, singleTransaction = false): Promise<NextResponse> {
  try {
    if (gatewayMode() && !hasDatabaseRequest()) return await withApplicationDatabase(()=>assessmentApi(work,request,singleTransaction));
    const execute = async () => {
      const profile = await requireApiRole("PARTICIPANT");
      if (request && !isSameOrigin(request)) throw new AssessmentError("INVALID_ORIGIN", "Permintaan tidak diizinkan.", 403);
      return work(profile.id);
    };
    // The answer route reuses one signed transaction for profile + write.
    // Errors escape the transaction callback before being mapped to HTTP responses.
    const data = gatewayMode() && singleTransaction
      ? await databaseTransaction(() => execute())
      : await execute();
    return NextResponse.json({ success: true, data }, { headers: privateHeaders });
  } catch (error) {
    let safe: AssessmentError;
    if (error instanceof AuthError) safe = new AssessmentError(error.reason === "unauthenticated" ? "UNAUTHORIZED" : "FORBIDDEN", "Akses peserta diperlukan.", error.reason === "unauthenticated" ? 401 : 403);
    else if (error instanceof ZodError || error instanceof SyntaxError) safe = new AssessmentError("VALIDATION_ERROR", "Data permintaan tidak valid.", 422);
    else safe = publicAssessmentError(error);
    if (safe.httpStatus === 503) reportFailure("ASSESSMENT_API", error);
    // No request body, answers, user details or database error text is logged.
    return NextResponse.json({ success: false, error: { code: safe.code, message: safe.message } }, { status: safe.httpStatus, headers: privateHeaders });
  }
}
export async function readAssessmentJson(request: Request) {
  if (!request.headers.get("content-type")?.startsWith("application/json")) throw new AssessmentError("INVALID_CONTENT_TYPE", "Gunakan format JSON.", 415);
  const text = await request.text();
  if (text.length > 20000) throw new AssessmentError("REQUEST_TOO_LARGE", "Permintaan terlalu besar.", 413);
  return JSON.parse(text) as unknown;
}
