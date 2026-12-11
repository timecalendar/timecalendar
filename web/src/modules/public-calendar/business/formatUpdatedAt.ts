import { formatDistanceToNowStrict } from "date-fns"
import { enUS, fr } from "date-fns/locale"
import type { TFunction } from "i18next"

/** "Mis à jour il y a 5 minutes" for an ISO instant; null when invalid. */
export const formatUpdatedAt = (
  updatedAt: string,
  now: Date,
  t: TFunction<"publicCalendar">,
  language: string,
) => {
  const date = new Date(updatedAt)
  if (Number.isNaN(date.getTime())) return null
  if (now.getTime() - date.getTime() < 60_000) return t("updated.justNow")
  const distance = formatDistanceToNowStrict(date, {
    locale: language === "en" ? enUS : fr,
  })
  return t("updated.ago", { distance })
}
