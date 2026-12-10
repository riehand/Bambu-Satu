import { z } from "zod";
import { appointmentApi, readAppointmentJson } from "@/lib/appointments/http";
import { runtimeAppointmentAction } from "@/lib/appointments/runtime";
import { gatewayMode } from "@/lib/dal/context";
import { AppointmentError } from "@/lib/appointments/service";

const actionSchema = z.object({ operation: z.enum(["ACCEPT", "REJECT", "CANCEL"]), reason: z.string().trim().max(500).optional() });
export async function POST(request: Request, { params }: { params: Promise<{ appointmentId: string }> }) {
 return appointmentApi("PARTY", async actor => {
  const id = z.uuid().parse((await params).appointmentId);
  const input = actionSchema.parse(await readAppointmentJson(request));
  if (actor.role !== "PARTICIPANT" && actor.role !== "PSYCHOLOGIST") throw new AppointmentError("FORBIDDEN", "Akses tidak diizinkan.", 403);
  if (actor.role === "PARTICIPANT" && input.operation !== "CANCEL") throw new AppointmentError("FORBIDDEN", "Hanya psikolog yang ditugaskan dapat memutuskan permintaan.", 403);
  if (actor.role === "PSYCHOLOGIST" && input.operation === "CANCEL" && !input.reason) throw new AppointmentError("CANCELLATION_REASON_REQUIRED", "Alasan pembatalan wajib diisi.", 422);
  if (!gatewayMode()) throw new AppointmentError("LIFECYCLE_UNAVAILABLE", "Layanan perubahan janji belum tersedia.", 503);
  return runtimeAppointmentAction(actor.id, actor.role, id, input.operation, input.reason);
 }, request, true);
}
