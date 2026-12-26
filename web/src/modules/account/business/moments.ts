import { format, isToday } from "date-fns"
import { localeOf } from "@/modules/calendar/business/repeatWords"

/** "14:05", in the time of this computer. */
export const timeOf = (instant: string) => format(new Date(instant), "HH:mm")

/** "12 mars" or "12 March", as in screens.md. */
export const dayOf = (instant: string, language: string) =>
  new Intl.DateTimeFormat(language === "en" ? "en-GB" : language, {
    day: "numeric",
    month: "long",
  }).format(new Date(instant))

/** "jeu. 5 nov. 2026" or "Thu, Nov 5, 2026". */
export const dayOfYearOf = (date: Date, language: string) =>
  new Intl.DateTimeFormat(localeOf(language), {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(date)

/** The parameters of a "Last synced at 14:05", and whether it needs its day. */
export const momentOf = (instant: string, language: string) => ({
  isToday: isToday(new Date(instant)),
  time: timeOf(instant),
  date: dayOf(instant, language),
})
