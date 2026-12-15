import { NextResponse } from "next/server";
import { unstable_rethrow } from "next/navigation";
import { reportFailure } from "@/lib/diagnostics";
import { isSameOrigin, jsonError, privateHeaders } from "@/lib/auth/http";
import { AuthError, getCurrentProfile } from "@/lib/auth/session";
import { changeOwnPassword, PasswordChangeError } from "@/lib/auth/password-change";
import { passwordChangeSchema } from "@/lib/validations/account";

const failures = {
  AUTH_REQUIRED: [401, "Sesi berakhir. Silakan masuk kembali."],
  ACCOUNT_INACTIVE: [403, "Akun Anda tidak aktif. Hubungi pengelola."],
  CURRENT_PASSWORD_INVALID: [400, "Password saat ini tidak sesuai."],
  SAME_PASSWORD: [422, "Password baru harus berbeda dari password saat ini."],
  WEAK_PASSWORD: [422, "Password baru belum memenuhi ketentuan keamanan."],
  PASSWORD_MISMATCH: [422, "Konfirmasi password baru tidak cocok."],
  REAUTHENTICATION_REQUIRED: [403, "Demi keamanan, keluar lalu masuk kembali sebelum mengganti password."],
  RATE_LIMITED: [429, "Terlalu banyak percobaan. Silakan coba lagi nanti."],
  AUTH_UNAVAILABLE: [503, "Layanan akun sedang tidak tersedia. Coba lagi nanti."],
} as const;
type Failure = keyof typeof failures;
const fields: Partial<Record<Failure, string>> = {
  CURRENT_PASSWORD_INVALID: "currentPassword", SAME_PASSWORD: "newPassword", WEAK_PASSWORD: "newPassword", PASSWORD_MISMATCH: "confirmPassword",
};
const fail = (code: Failure) => jsonError(failures[code][1], failures[code][0], code, fields[code]);

// Any active role changes only its own password. The body never echoes a password.
export async function POST(request: Request) {
  try {
    if (!isSameOrigin(request)) return jsonError("Permintaan tidak diizinkan.", 403, "INVALID_ORIGIN");
    if (!request.headers.get("content-type")?.startsWith("application/json")) return jsonError("Gunakan JSON.", 415, "INVALID_CONTENT_TYPE");
    const raw = await request.text();
    if (raw.length > 2000) return jsonError("Permintaan terlalu besar.", 413, "REQUEST_TOO_LARGE");
    let profile;
    try { profile = await getCurrentProfile(); }
    catch (error) {
      unstable_rethrow(error);
      if (error instanceof AuthError) return fail(error.reason === "inactive" ? "ACCOUNT_INACTIVE" : "AUTH_REQUIRED");
      throw error;
    }
    let body: unknown;
    try { body = JSON.parse(raw); } catch { return jsonError("Data tidak valid.", 400, "INVALID_INPUT"); }
    const parsed = passwordChangeSchema.safeParse(body);
    if (!parsed.success) {
      const code = parsed.error.issues.map(issue => issue.message).find((message): message is Failure => message in failures);
      return code ? fail(code) : jsonError("Data tidak valid.", 400, "INVALID_INPUT");
    }
    const result = await changeOwnPassword({ userId: profile.id, email: profile.email, currentPassword: parsed.data.currentPassword, newPassword: parsed.data.newPassword });
    return NextResponse.json({ success: true, message: "Password berhasil diperbarui.", data: result }, { headers: privateHeaders });
  } catch (error) {
    if (error instanceof PasswordChangeError) return fail(error.code);
    reportFailure("AUTH_USER", error);
    return fail("AUTH_UNAVAILABLE");
  }
}
