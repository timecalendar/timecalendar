import { useCalendarSync } from "../../business/useCalendarSync"
import type { TimetableNavigation } from "../../business/useTimetableNavigation"
import { useWorkspaceStore } from "../../store/calendarStore"
import type { CalendarViewMode } from "../../types"
import { CalendarToolbar } from "../CalendarToolbar/CalendarToolbar"

export type WorkspaceToolbarProps = {
  hasTimetable: boolean
  mobile: boolean
  view: CalendarViewMode
  sidebarOpen: boolean
  navigation: TimetableNavigation
  onToggleSidebar: () => void
  onChangeView: (view: CalendarViewMode) => void
  onShowShortcuts: () => void
  onSearch: () => void
  onNewEvent: () => void
}

/** The workspace toolbar, with the background sync status of its calendars. */
export function WorkspaceToolbar({
  navigation,
  ...props
}: WorkspaceToolbarProps) {
  const sync = useCalendarSync()
  const hasMissingCalendar = useWorkspaceStore((state) =>
    state.calendars.some(({ missingAt }) => missingAt),
  )
  return (
    <CalendarToolbar
      {...props}
      title={navigation.title}
      hasMissingCalendar={hasMissingCalendar}
      onPrevious={navigation.previous}
      onNext={navigation.next}
      onToday={navigation.today}
      onPrint={() => window.print()}
      sync={{
        visible: sync.hasRemoteCalendars,
        fetching: sync.isFetching,
        error: sync.isError,
        lastSyncedAt: sync.lastSyncedAt,
        onRefresh: () => void sync.refetch(),
      }}
    />
  )
}
