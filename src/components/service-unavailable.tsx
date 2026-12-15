"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { useI18n } from "@/components/preferences/preference-provider";
export function ServiceUnavailable({ title, message }: { title?: string; message?: string }) {
  const router = useRouter();
  const { t } = useI18n();
  const [pending, startTransition] = useTransition();
  return <section className="wb-card service-unavailable" role="status"><h2>{title ?? t.common.serviceUnavailable.title}</h2><p>{message ?? t.common.serviceUnavailable.message}</p><div className="wb-actions"><button type="button" className="wb-button secondary" disabled={pending} onClick={() => startTransition(() => router.refresh())}>{pending ? t.common.reloading : t.common.retry}</button><Link href="/help">{t.common.helpCenter}</Link></div></section>;
}