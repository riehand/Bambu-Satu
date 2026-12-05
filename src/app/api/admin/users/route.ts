import { adminApi, adminQuery } from "@/lib/admin/http";
import { adminUsers } from "@/lib/admin/service";
import { userQuery } from "@/lib/validations/admin";
export async function GET(request: Request) {
  return adminApi(id => adminUsers(id, userQuery.parse(adminQuery(request))));
}
