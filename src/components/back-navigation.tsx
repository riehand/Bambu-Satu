"use client";
import Link from "next/link";
import { Icon } from "@/components/participant/icons";
import styles from "./back-navigation.module.css";

const destinations = {
  home: { href: "/", label: "Kembali ke beranda" },
  login: { href: "/auth/login", label: "Kembali ke login" },
  participant: { href: "/participant/dashboard", label: "Kembali ke dashboard" },
  history: { href: "/participant/history", label: "Kembali ke riwayat asesmen" },
  directory: { href: "/participant/psychologists", label: "Kembali ke direktori" },
  appointments: { href: "/participant/appointments", label: "Kembali ke daftar janji" },
  psychologist: { href: "/psychologist/dashboard#overview", label: "Kembali ke ringkasan" },
} as const;
export type BackDestination = keyof typeof destinations;
export function BackLink({ target }: { target: BackDestination }) {
  const { href, label } = destinations[target];
  return <Link className={styles.back} href={href}><Icon name="arrow"/>{label}</Link>;
}
export function BackAction({ children, onClick, disabled = false }: { children: React.ReactNode; onClick: () => void; disabled?: boolean }) {
  return <button className={styles.back} type="button" disabled={disabled} onClick={onClick}><Icon name="arrow"/>{children}</button>;
}
