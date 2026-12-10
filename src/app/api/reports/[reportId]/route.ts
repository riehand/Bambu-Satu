import { appointmentApi } from "@/lib/appointments/http";
import { getReportForActor } from "@/lib/appointments/service";
import { reportIdSchema, appointmentIdSchema } from "@/lib/validations/appointment";

export async function GET(_request: Request, context: { params: Promise<{ reportId: string }> }) {
  return appointmentApi("PARTY", async ({ id, role }) => {
    if (role !== "PARTICIPANT" && role !== "PSYCHOLOGIST") return null;
    const scope = new URL(_request.url).searchParams.get("appointmentId");
    return getReportForActor(id, role, reportIdSchema.parse((await context.params).reportId), scope === null ? undefined : appointmentIdSchema.parse(scope));
  });
}
