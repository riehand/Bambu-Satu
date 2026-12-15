import { Suspense } from "react";
import Loading from "../loading";
import { requirePageRole } from "@/lib/auth/session";
import { AdminConsole } from "@/components/admin/console";
import { AdminHeader } from "@/components/admin/admin-header";
import { jakartaDate } from "@/lib/psychologist/availability-config";

async function AdminDashboardContent() {
  const profile = await requirePageRole("SUPERADMIN");
  const now = new Date();
  return <div className="admin-page"><AdminHeader fullName={profile.fullName}/><AdminConsole today={jakartaDate(now)} from={jakartaDate(new Date(now.getTime() - 29 * 86400000))}/></div>;
}

export default function AdminDashboard() { return <Suspense fallback={<Loading/>}><AdminDashboardContent/></Suspense>; }