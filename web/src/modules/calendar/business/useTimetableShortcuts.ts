import type { CalendarViewMode } from "../types"
import { useKeyboardShortcuts } from "./useKeyboardShortcuts"
import type { TimetableNavigation } from "./useTimetableNavigation"

/** The timetable's keyboard shortcuts: periods, views, search and help. */
export function useTimetableShortcuts({
  navigation,
  setView,
  openSearch,
  openHelp,
  enabled = true,
}: {
  navigation: Pick<TimetableNavigation, "previous" | "next" | "today">
  setView: (view: CalendarViewMode) => void
  openSearch: () => void
  openHelp: () => void
  enabled?: boolean
}) {
  useKeyboardShortcuts(
    {
      previous: navigation.previous,
      next: navigation.next,
      today: navigation.today,
      workWeek: () => setView("workWeek"),
      week: () => setView("week"),
      day: () => setView("day"),
      agenda: () => setView("agenda"),
      search: openSearch,
      help: openHelp,
    },
    enabled,
  )
}
