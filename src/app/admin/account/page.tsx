import { Suspense } from "react";
import Loading from "../loading";
import { requirePageRole } from "@/lib/auth/session";
import { AdminHeader } from "@/components/admin/admin-header";
import { BackLink } from "@/components/back-navigation";
import { AccountSettings } from "@/components/account/password-change-form";
import "@/components/admin/console.css";

async function AdminAccountContent() {
  const profile = await requirePageRole("SUPERADMIN");
  return <div className="admin-page wb-account-admin"><AdminHeader fullName={profile.fullName}/><main id="admin-main" className="wb-account-page"><AccountSettings back={<BackLink target="adminDashboard"/>}/></main></div>;
}

export default function AdminAccountPage() { return <Suspense fallback={<Loading/>}><AdminAccountContent/></Suspense>; }
