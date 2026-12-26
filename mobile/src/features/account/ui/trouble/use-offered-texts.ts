import type { NamedOffer } from "@timecalendar/client-core/sync"
import { useTranslation } from "react-i18next"

import {
  formatEventDateRange,
  resolveLocale,
} from "@/features/calendar/data/format"
import { repeatText } from "@/features/calendar/data/repeat-words"
import { readRule } from "@/features/personal-events/data"
import { useDisplayZone } from "@/features/settings/prefs"
import { useUses24HourClock } from "@/hooks/use-uses-24-hour-clock"

const isObject = (value: unknown): value is object =>
  typeof value === "object" && value !== null

type Line = { readonly key: string; readonly text: string }

/** What the sentence does not say already: when, where, the notes, the tasks. */
export function useOfferedTexts(): (offer: NamedOffer) => readonly Line[] {
  const { t, i18n } = useTranslation()
  const zone = useDisplayZone()
  const uses24HourClock = useUses24HourClock()
  const locale = resolveLocale(i18n.language)

  const formatTime = (time: unknown) => {
    const { startsAt, endsAt } = (time ?? {}) as Record<string, unknown>
    const start = new Date(String(startsAt))
    const end = new Date(String(endsAt))
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return ""
    return formatEventDateRange(
      start,
      end,
      locale,
      false,
      zone,
      uses24HourClock,
    )
  }
  const toText = (value: unknown) => (typeof value === "string" ? value : "")

  return ({ fields, tasks }) =>
    [
      { key: "time", text: formatTime(fields["time"]) },
      {
        key: "repeat",
        text: isObject(fields["repeat"])
          ? repeatText(t, locale, readRule(fields["repeat"]))
          : "",
      },
      { key: "location", text: toText(fields["location"]) },
      { key: "description", text: toText(fields["description"]) },
      ...tasks.map((task) => {
        const text = toText(task.fields["text"])
        return {
          key: task.record,
          text: text && t("account.trouble.offer.task", { text }),
        }
      }),
    ].filter(({ text }) => text.trim() !== "")
}
