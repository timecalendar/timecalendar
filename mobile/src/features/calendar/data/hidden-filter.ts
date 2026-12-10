import type { CalendarEvent } from "./types"

export interface HiddenEventFilter {
  hiddenUids: ReadonlySet<string>
  hiddenNames: ReadonlySet<string>
}

/**
 * Whether the user hid this event — by uid ("this event") or by title ("all
 * events named X"). Hiding is a SYNCED-event feature (Flutter parity: only a
 * synced event offers Hide, and the hidden-events screen manages only those), so
 * a personal event is never hidden: a hide-by-name of a course must not swallow
 * the user's own event of the same title, which nothing could then un-hide
 * (G3-M12). Shared by the range read and the calendar window pages.
 */
export function isHiddenByUser(
  event: Pick<CalendarEvent, "identity" | "title">,
  { hiddenUids, hiddenNames }: HiddenEventFilter,
): boolean {
  if (event.identity.source === "personal") return false
  return (
    hiddenUids.has(event.identity.uid) ||
    (event.title !== undefined && hiddenNames.has(event.title))
  )
}
