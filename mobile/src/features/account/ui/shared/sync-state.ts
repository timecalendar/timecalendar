import type { SignedInState, SyncState } from "@timecalendar/client-core/sync"
import { formatInTimeZone } from "date-fns-tz"
import { useTranslation } from "react-i18next"

import {
  formatClockTime,
  formatDayAs,
  resolveLocale,
} from "@/features/calendar/data"
import { useDisplayZone } from "@/features/settings/prefs"
import { useUses24HourClock } from "@/hooks/use-uses-24-hour-clock"

export type RunningState = Extract<
  SignedInState,
  { status: "upToDate" | "waiting" }
>

/** Nothing is in the way: what waits goes on its own. */
export const isRunning = (state: SyncState): state is RunningState =>
  state.status === "upToDate" || state.status === "waiting"

/** An hour alone would be read as one of today. */
function isToday(date: Date, zone: string): boolean {
  const getDay = (of: Date) => formatInTimeZone(of, zone, "yyyy-MM-dd")
  return getDay(date) === getDay(new Date())
}

/** When everything was last in order. Nothing before the first sync. */
export function useLastSyncText(at: string | null): string | undefined {
  const { t, i18n } = useTranslation()
  const zone = useDisplayZone()
  const uses24HourClock = useUses24HourClock()
  if (!at) return undefined
  const locale = resolveLocale(i18n.language)
  const date = new Date(at)
  const time = formatClockTime(date, locale, zone, uses24HourClock)
  return isToday(date, zone)
    ? t("account.sync.last", { time })
    : t("account.sync.lastOn", {
        time,
        date: formatDayAs(date, "d MMMM", locale, zone),
      })
}
