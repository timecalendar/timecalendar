import type { SavedCalendar, SyncedCalendar } from "../types"
import { findWeekWithEvents, startOfCalendarWeek } from "./dateHelpers"
import type { TimetableNavigation } from "./useTimetableNavigation"

/** Landing on a new calendar's courses. */
export function useWorkspaceOnboarding(
  navigation: Pick<TimetableNavigation, "anchor" | "goTo">,
) {
  const onAdded = (_calendar: SavedCalendar, synced: SyncedCalendar | null) => {
    if (!synced || synced.events.length === 0) return
    // Land on the new calendar's courses when this week has none.
    const target = findWeekWithEvents(synced.events, navigation.anchor)
    if (
      target &&
      target.getTime() !== startOfCalendarWeek(navigation.anchor).getTime()
    )
      navigation.goTo(target)
  }

  return { onAdded }
}
