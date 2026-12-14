"use client";
import Link from "next/link";
import { useI18n } from "@/components/preferences/preference-provider";
export function NotFoundView() {
  const { t } = useI18n();
  return <section className="wb-card"><h1>{t.common.notFound.title}</h1><p>{t.common.notFound.message}</p><div className="wb-actions"><Link className="wb-button" href="/participant/dashboard">{t.common.notFound.action}</Link></div></section>;
}