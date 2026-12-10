import { adminApi, adminQuery } from "@/lib/admin/http";
import { adminAudit } from "@/lib/admin/service";
import { auditQuery } from "@/lib/validations/admin";
export async function GET(request: Request) {
  return adminApi(id => adminAudit(id, auditQuery.parse(adminQuery(request))));
}
