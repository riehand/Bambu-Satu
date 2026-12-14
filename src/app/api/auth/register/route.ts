import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { registerSchema } from "@/lib/validations/auth";
import { getSiteUrl, jsonError, privateHeaders } from "@/lib/auth/http";
import { logRegistrationFailure, type RegistrationStage } from "@/lib/auth/registration-diagnostics";

const pendingMessage = "Jika pendaftaran dapat diproses, periksa email Anda untuk konfirmasi. Jika sudah memiliki akun, silakan masuk. Periksa folder spam atau hubungi pengelola jika email belum diterima.";

export async function POST(request: Request) {
  let stage: RegistrationStage = "SITE_URL_RESOLUTION";
  try {
    // Resolve once for both CSRF and email redirect; never trust Host as a fallback.
    const siteUrl = getSiteUrl();
    if (request.headers.get("origin") !== siteUrl) return jsonError("Permintaan tidak diizinkan.", 403, "INVALID_ORIGIN");
    stage = "REQUEST_VALIDATION";
    const parsed = registerSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return jsonError(parsed.error.issues[0].message, 400, "VALIDATION_ERROR", String(parsed.error.issues[0].path[0] ?? ""));
    const input = parsed.data;
    // Supabase Auth's existing profile trigger and UNIQUE institutional_id
    // constraint are authoritative, including concurrent registrations. Public
    // signup must not need owner SQL or enumerate profiles before authentication.
    stage = "SUPABASE_CLIENT_INITIALIZATION";
    const supabase = await createClient();
    stage = "SUPABASE_SIGNUP";
    const { data, error } = await supabase.auth.signUp({
      email: input.email,
      password: input.password,
      options: {
        emailRedirectTo: `${siteUrl}/auth/confirm`,
        data: {
          full_name: input.fullName, user_type: input.userType,
          institutional_id: input.institutionalId, phone_number: input.phoneNumber,
        },
      },
    });
    if (error) {
      if (["user_already_exists", "email_exists"].includes(error.code ?? "")) {
        return NextResponse.json({ success: true, result: "CONFIRMATION_PENDING", message: pendingMessage }, { status: 202, headers: privateHeaders });
      }
      logRegistrationFailure(stage, error);
      if (error.status === 429) return jsonError("Terlalu banyak percobaan. Silakan coba lagi nanti.", 429, "RATE_LIMITED");
      if (error.code === "weak_password") return jsonError("Password belum memenuhi kebijakan keamanan. Gunakan password yang lebih kuat.", 400, "WEAK_PASSWORD");
      if (["email_address_invalid", "validation_failed"].includes(error.code ?? "")) return jsonError("Data pendaftaran belum valid. Periksa kembali informasi Anda.", 400, "REGISTRATION_INVALID");
      return jsonError("Pendaftaran belum dapat diproses. Periksa data, gunakan NIM/NIP Anda sendiri, atau coba lagi nanti. Jika sudah mendaftar, silakan masuk.", 503, "REGISTRATION_FAILED");
    }
    stage = "RESPONSE_GENERATION";
    return NextResponse.json({
      success: true,
      result: data.session ? "READY" : "CONFIRMATION_PENDING",
      message: data.session ? "Pendaftaran diproses. Silakan masuk untuk melanjutkan." : pendingMessage,
    }, { status: 202, headers: privateHeaders });
  } catch (error) {
    logRegistrationFailure(stage, error);
    const status = stage === "REQUEST_VALIDATION" || stage === "RESPONSE_GENERATION" ? 500 : 503;
    return jsonError("Layanan pendaftaran sedang tidak tersedia. Silakan coba lagi nanti.", status, "REGISTRATION_UNAVAILABLE");
  }
}
