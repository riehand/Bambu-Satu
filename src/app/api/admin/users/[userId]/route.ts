import { adminApi, adminQuery } from "@/lib/admin/http";
import { adminUser } from "@/lib/admin/service";
import { z } from "zod";
export async function GET(request: Request, context: { params: Promise<{ userId: string }> }) {
  return adminApi(async id => { z.object({}).strict().parse(adminQuery(request)); return adminUser(id, (await context.params).userId); });
}

export async function PATCH(request: Request, context: { params: Promise<{ userId: string }> }) {
 const { adminJson } = await import("@/lib/admin/http");
 const { changeAccountStatus } = await import("@/lib/admin/service");
 return adminApi(async actor => changeAccountStatus(actor, (await context.params).userId, await adminJson(request)), request);
}
