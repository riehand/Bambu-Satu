"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { useI18n } from "@/components/preferences/preference-provider";
export function RequestRecovery() {
  const router = useRouter();
  const { t } = useI18n();
  const [pending, startTransition] = useTransition();
  return <section className="wb-card" role="status" aria-busy={pending}>
    <h1>{t.common.recovery.title}</h1>
    <p>{t.common.recovery.message}</p>
    <button className="wb-button" disabled={pending} onClick={() => startTransition(() => router.refresh())}>{pending ? t.common.reloading : t.common.retry}</button>
    <Link className="wb-button secondary" href="/participant/history">{t.common.recovery.history}</Link>
  </section>;
}