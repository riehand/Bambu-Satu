"use client";
import { LogoutButton } from "./logout-button";
import { useI18n } from "@/components/preferences/preference-provider";

export function RolePlaceholder({ title, name }: { title: string; name: string }) {
  const { t } = useI18n();
  return <div className="min-h-screen bg-wb-mint p-8">
    <div className="max-w-4xl mx-auto bg-wb-surface rounded-2xl shadow-sm p-8 border border-wb-border">
      <h1 className="text-3xl font-bold text-wb-green mb-2">{title}</h1>
      <p className="text-wb-muted mb-6">{t.common.placeholder(name)}</p>
      <LogoutButton />
    </div>
  </div>;
}