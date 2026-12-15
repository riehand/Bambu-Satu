"use client";
import { useI18n } from "@/components/preferences/preference-provider";
export default function ParticipantError({ retry }: { retry: () => void }) {
  const { t } = useI18n();
  return <div className="wb-app wb-loading"><h1>{t.common.pageError.title}</h1><p>{t.common.pageError.participantMessage}</p><button className="wb-button" onClick={retry}>{t.common.retry}</button></div>;
}