import type { TFunction } from "i18next"
import { toast } from "sonner"
import { siteUrl } from "@/lib/env"
import type { SavedCalendar } from "../../types"

/** Copies a calendar's `/c/<token>` share link to the clipboard. */
export async function copyShareLink(
  calendar: SavedCalendar,
  t: TFunction<"calendar">,
) {
  const url = siteUrl(`/c/${calendar.token}`) || `/c/${calendar.token}`
  try {
    await navigator.clipboard.writeText(
      url.startsWith("/") ? `${window.location.origin}${url}` : url,
    )
    toast.success(t("calendarList.linkCopied"))
  } catch {
    toast.error(t("calendarList.copyFailed"))
  }
}
