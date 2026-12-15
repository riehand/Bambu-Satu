"use client";
import Link from "next/link";
import { Brand } from "@/components/participant/icons";
import { LogoutButton } from "@/components/logout-button";
import { PreferenceControls } from "@/components/preferences/preference-controls";
import { useI18n } from "@/components/preferences/preference-provider";

export function AdminHeader({ fullName }: { fullName: string }) {
  const { t } = useI18n();
  return <><a className="wb-skip" href="#admin-main">{t.admin.skip}</a><header className="admin-header"><Link href="/admin/dashboard" aria-label={t.admin.homeLabel}><Brand/></Link><span>{fullName}</span><Link href="/admin/account" className="admin-account-link">{t.account.nav}</Link><PreferenceControls/><LogoutButton/></header></>;
}