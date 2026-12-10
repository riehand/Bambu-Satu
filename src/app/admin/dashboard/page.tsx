import { Suspense } from "react";
import Loading from "../loading";
import { requirePageRole } from "@/lib/auth/session";
import { Brand } from "@/components/participant/icons";
import Link from "next/link";
import { AdminConsole } from "@/components/admin/console";
import { LogoutButton } from "@/components/logout-button";
import { jakartaDate } from "@/lib/psychologist/availability-config";

async function AdminDashboardContent() {
  const profile = await requirePageRole("SUPERADMIN");
  const now = new Date();
  return <div className="admin-page"><a className="wb-skip" href="#admin-main">Lewati ke konten</a><header className="admin-header"><Link href="/admin/dashboard" aria-label="WellBeing Hub dashboard administrasi"><Brand/></Link><span>{profile.fullName}</span><LogoutButton/></header><AdminConsole today={jakartaDate(now)} from={jakartaDate(new Date(now.getTime() - 29 * 86400000))}/></div>;
}

export default function AdminDashboard() { return <Suspense fallback={<Loading/>}><AdminDashboardContent/></Suspense>; }
