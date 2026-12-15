import type { Locale } from "@/lib/preferences";
import common from "./messages/common";
import auth from "./messages/auth";
import publicPages from "./messages/public";
import assessment from "./messages/assessment";
import participant from "./messages/participant";
import services from "./messages/services";
import psychologist from "./messages/psychologist";
import booking from "./messages/booking";
import admin from "./messages/admin";
import account from "./messages/account";

/*
 * Centralised interface catalogs (Phase 9 Sprint 4). Each area module keeps the
 * Indonesian and English copy side by side; `en` is typed as `typeof id`, so a
 * missing or extra key fails the TypeScript check. Published instrument items,
 * response labels and the approved chatbot notice are NOT in these catalogs:
 * they come from the database or their own versioned source and are never
 * translated here.
 */
const areas = { common, auth, public: publicPages, assessment, participant, services, psychologist, booking, admin, account } as const;
type Areas = typeof areas;
export type Dictionary = { [K in keyof Areas]: Areas[K]["id"] };

function build(locale: Locale): Dictionary {
  return Object.fromEntries(Object.entries(areas).map(([key, value]) => [key, value[locale]])) as Dictionary;
}
export const dictionaries: Record<Locale, Dictionary> = { id: build("id"), en: build("en") };
export function getDictionary(locale: Locale) { return dictionaries[locale]; }
