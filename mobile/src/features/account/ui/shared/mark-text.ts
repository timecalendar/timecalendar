import type { TFunction } from "i18next"

import { type AppLocale, formatShortDay } from "@/features/calendar/data"

/** What happened to a date. Null when each side of a comparison says it. */
export type DayOfMark = {
  readonly what: "removed" | "changed" | null
  /** Null when nothing here gives it. */
  readonly day: Date | null
}

const KEYS = {
  removed: "account.joining.field.removedDate",
  changed: "account.joining.field.changedDate",
} as const

/** "Date supprimée : jeu. 5 nov. 2026", or without its day. */
export function getMarkText(
  { what, day }: DayOfMark,
  { t, locale, zone }: { t: TFunction; locale: AppLocale; zone: string },
): string {
  const key = what ? KEYS[what] : "account.joining.field.date"
  return day
    ? t(`${key}On`, { day: formatShortDay(day, locale, zone) })
    : t(key)
}
