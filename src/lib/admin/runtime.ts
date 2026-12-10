import "server-only";
import { assertDatabaseActor, databaseTransaction, DalError } from "@/lib/dal/context";
import { AdminError } from "./errors";

export async function adminGateway<T>(actorId: string, action: string, input: object): Promise<T> {
  try {
    return await databaseTransaction(async tx => {
      assertDatabaseActor(actorId, "SUPERADMIN");
      // Configure timeouts before the gateway statement starts. A function SET
      // statement_timeout does not bound an already-running outer statement.
      await tx.$executeRaw`SET LOCAL lock_timeout = '2s'`;
      await tx.$executeRaw`SET LOCAL statement_timeout = '5s'`;
      const [row] = await tx.$queryRaw<Array<{ value: T }>>`SELECT wb_guard.admin_management(${action}::text,${JSON.stringify(input)}::jsonb) AS value`;
      return row.value;
    });
  } catch (error) {
    if (error instanceof DalError && error.code === "FORBIDDEN") throw new AdminError("FORBIDDEN", "Akses administrator aktif diperlukan.", 403);
    const messages: Record<string,string> = {
      PERIOD_NOT_FOUND: "Periode tidak ditemukan.", USER_NOT_FOUND: "Pengguna tidak ditemukan.",
      PERIOD_DUPLICATE: "Periode yang sama sudah tersimpan. Muat ulang daftar.",
      PERIOD_OUTSIDE_DATES: "Tanggal efektif periode belum berlaku atau sudah berakhir.",
      PERIOD_IMMUTABLE: "Periode historis atau sudah digunakan tidak dapat diubah.",
      PERIOD_HAS_IN_PROGRESS: "Periode masih memiliki asesmen berlangsung; selesaikan asesmen sebelum mengganti atau menonaktifkan periode.",
      ACCOUNT_HAS_ACTIVE_WORK: "Akun masih memiliki asesmen, janji, atau konsultasi aktif. Tidak ada aktivitas yang dibatalkan.",
      ADMIN_STATE_CONFLICT: "Status berubah sejak halaman dimuat. Muat ulang sebelum mencoba lagi.",
      QUOTA_MUST_INCREASE: "Kuota periode aktif hanya boleh dinaikkan.",
      ADMIN_REASON_REQUIRED: "Alasan wajib diisi, 5?500 karakter.",
    };
    if (error instanceof DalError && messages[error.code]) throw new AdminError(error.code, messages[error.code], error.code.endsWith("NOT_FOUND") ? 404 : 409);
    // No fallback to owner/ORM reads when the reviewed gateway has not been activated.
    throw new AdminError("ADMIN_UNAVAILABLE", "Gateway administrasi belum tersedia atau permintaan belum dapat dikonfirmasi. Muat ulang daftar sebelum mencoba lagi.", 503);
  }
}
