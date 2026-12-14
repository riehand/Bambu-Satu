"use client";
import { useI18n } from "@/components/preferences/preference-provider";
export function LoadingView() {
  const { t } = useI18n();
  return <div className="wb-app wb-loading" role="status" aria-live="polite"><p>{t.common.loading}</p><div className="wb-skeleton" aria-hidden="true"/><div className="wb-skeleton" aria-hidden="true"/></div>;
}