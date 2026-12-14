"use client";
import Link from "next/link";
import { useI18n } from "@/components/preferences/preference-provider";
export function PageError({ retry }: { retry: () => void }) {
  const { t } = useI18n();
  return <main className="wb-page-error" style={{padding:32,maxWidth:800,margin:"auto"}}><h1 className="text-2xl font-semibold">{t.common.pageError.title}</h1><p className="my-4">{t.common.pageError.message}</p><button className="rounded-lg bg-wb-primary px-5 py-3 text-wb-on-primary" onClick={retry}>{t.common.retry}</button><Link className="ml-5 underline text-wb-green" href="/help">{t.common.help}</Link></main>;
}