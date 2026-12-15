"use client";
import Link from "next/link";
import { Icon } from "@/components/participant/icons";
import { useI18n } from "@/components/preferences/preference-provider";
import "./back-navigation.css";

const destinations = {
  home: "/",
  login: "/auth/login",
  participant: "/participant/dashboard",
  history: "/participant/history",
  directory: "/participant/psychologists",
  appointments: "/participant/appointments",
  psychologist: "/psychologist/dashboard#overview",
  psychologistDashboard: "/psychologist/dashboard",
  adminDashboard: "/admin/dashboard",
} as const;
export type BackDestination = keyof typeof destinations;
// A query suffix is only ever appended to a fixed internal destination, and only
// when it is an already-encoded "?key=value" string (built by URLSearchParams).
const SAFE_SEARCH = /^\?[A-Za-z0-9%=&._+~*'()-]{1,400}$/;
export function BackLink({ target, search }: { target: BackDestination; search?: string }) {
  const { t } = useI18n();
  const href = destinations[target];
  const suffix = search && SAFE_SEARCH.test(search) && !href.includes("#") ? search : "";
  return <Link className="wb-back" href={`${href}${suffix}`}><Icon name="arrow"/>{t.common.back[target]}</Link>;
}
/** Holds the back link's space while a server-resolved destination streams in. */
export function BackPlaceholder() {
  return <span className="wb-back-placeholder" aria-hidden="true"/>;
}
export function BackAction({ children, onClick, disabled = false }: { children: React.ReactNode; onClick: () => void; disabled?: boolean }) {
  return <button className="wb-back" type="button" disabled={disabled} onClick={onClick}><Icon name="arrow"/>{children}</button>;
}