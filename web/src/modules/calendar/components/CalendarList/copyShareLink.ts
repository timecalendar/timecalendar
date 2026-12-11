import { toast } from "sonner"
import { siteUrl } from "@/lib/env"
import type { SavedCalendar } from "../../types"

/** Copies a calendar's `/c/<token>` share link to the clipboard. */
export async function copyShareLink(calendar: SavedCalendar) {
  const url = siteUrl(`/c/${calendar.token}`) || `/c/${calendar.token}`
  try {
    await navigator.clipboard.writeText(
      url.startsWith("/") ? `${window.location.origin}${url}` : url,
    )
    toast.success("Lien de partage copié")
  } catch {
    toast.error("Impossible de copier le lien")
  }
}
