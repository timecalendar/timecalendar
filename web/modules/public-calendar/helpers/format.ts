import { addDays } from "./dates.ts"
import type { EventKind } from "./types.ts"

const LOCALE = "fr-FR"

const timeFormat = new Intl.DateTimeFormat(LOCALE, {
  hour: "2-digit",
  minute: "2-digit",
})
const weekdayShort = new Intl.DateTimeFormat(LOCALE, { weekday: "short" })
const weekdayNarrow = new Intl.DateTimeFormat(LOCALE, { weekday: "narrow" })
const longDay = new Intl.DateTimeFormat(LOCALE, {
  weekday: "long",
  day: "numeric",
  month: "long",
})
const longDayWithYear = new Intl.DateTimeFormat(LOCALE, {
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
})
const shortDate = new Intl.DateTimeFormat(LOCALE, {
  day: "numeric",
  month: "short",
})
const shortDateWithYear = new Intl.DateTimeFormat(LOCALE, {
  day: "numeric",
  month: "short",
  year: "numeric",
})

const capitalize = (text: string) =>
  text.charAt(0).toUpperCase() + text.slice(1)

export const formatTime = (date: Date) => timeFormat.format(date)

export const formatTimeRange = (start: Date, end: Date) =>
  `${formatTime(start)} – ${formatTime(end)}`

/** "lun." */
export const formatWeekdayShort = (date: Date) => weekdayShort.format(date)

/** "L" */
export const formatWeekdayNarrow = (date: Date) =>
  weekdayNarrow.format(date).toUpperCase()

/** "Jeudi 10 décembre" */
export const formatLongDay = (date: Date) => capitalize(longDay.format(date))

/** "Jeudi 10 décembre 2026" */
export const formatLongDayWithYear = (date: Date) =>
  capitalize(longDayWithYear.format(date))

/** "5 janv." */
export const formatShortDate = (date: Date) => shortDate.format(date)

/** "7 – 13 déc. 2026", "28 déc. – 3 janv. 2027", "29 déc. 2025 – 4 janv. 2026" */
export function formatWeekRange(weekStart: Date): string {
  const weekEnd = addDays(weekStart, 6)
  if (weekStart.getFullYear() !== weekEnd.getFullYear()) {
    return `${shortDateWithYear.format(weekStart)} – ${shortDateWithYear.format(weekEnd)}`
  }
  if (weekStart.getMonth() === weekEnd.getMonth()) {
    return `${weekStart.getDate()} – ${shortDateWithYear.format(weekEnd)}`
  }
  return `${shortDate.format(weekStart)} – ${shortDateWithYear.format(weekEnd)}`
}

/** "1 h 30", "45 min", "2 h", "2 j", "1 j 4 h" */
export function formatDuration(start: Date, end: Date): string {
  const minutes = Math.max(
    0,
    Math.round((end.getTime() - start.getTime()) / 60_000),
  )
  if (minutes >= 24 * 60) {
    const days = Math.floor(minutes / (24 * 60))
    const restHours = Math.round((minutes % (24 * 60)) / 60)
    return restHours === 0 || restHours === 24
      ? `${days + (restHours === 24 ? 1 : 0)} j`
      : `${days} j ${restHours} h`
  }
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  if (hours === 0) return `${rest} min`
  return rest === 0
    ? `${hours} h`
    : `${hours} h ${String(rest).padStart(2, "0")}`
}

export const EVENT_KIND_LABELS: Record<EventKind, string> = {
  cm: "CM",
  td: "TD",
  tp: "TP",
  tp2: "TP",
  project: "Projet",
  exam: "Examen",
  class: "Cours",
}

export const formatUpdatedAt = (date: Date) =>
  `${shortDateWithYear.format(date)} à ${formatTime(date)}`
