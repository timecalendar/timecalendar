import Box from "@mui/material/Box"
import { useState } from "react"
import { CalendarViewportUI } from "@/modules/calendar/components/CalendarViewportUI"
import { CourseSearchDialog } from "@/modules/calendar/components/CourseSearchDialog/CourseSearchDialog"
import { EventDetailSheet } from "@/modules/calendar/components/EventDetailSheet/EventDetailSheet"
import { PrintScheduleViewUI } from "@/modules/calendar/components/PrintScheduleView/PrintScheduleViewUI"
import { ShortcutsDialogUI } from "@/modules/calendar/components/ShortcutsDialogUI"
import { TimetableScreenUI } from "@/modules/calendar/components/TimetableScreenUI"
import { useEventSelection } from "@/modules/calendar/business/useEventSelection"
import { useIsMobile } from "@/modules/calendar/business/useIsMobile"
import { useNow } from "@/modules/calendar/business/useNow"
import { useTimetableNavigation } from "@/modules/calendar/business/useTimetableNavigation"
import { useTimetableShortcuts } from "@/modules/calendar/business/useTimetableShortcuts"
import type { CalendarViewMode, SyncedCalendar } from "@/modules/calendar/types"
import { useDocumentTitle } from "../../business/useDocumentTitle"
import { usePublicTimetableActions } from "../../business/usePublicTimetableActions"
import {
  initialSharedAnchor,
  useSharedTimetableEvents,
} from "../../business/useSharedTimetableEvents"
import { OpenInAppBar } from "../OpenInAppBar"
import { PublicTimetableHeaderUI } from "../PublicTimetableHeader/PublicTimetableHeaderUI"

/** A shared timetable, read-only: browse, search, export, save. */
export function PublicTimetable({
  synced,
  syncedAt,
}: {
  synced: SyncedCalendar
  syncedAt: string
}) {
  const { calendar } = synced
  const mobile = useIsMobile()
  const now = useNow()
  const events = useSharedTimetableEvents(synced)
  const [view, setView] = useState<CalendarViewMode>("workWeek")
  const navigation = useTimetableNavigation({
    events,
    view,
    mobile,
    initialAnchor: initialSharedAnchor(synced),
  })
  const selection = useEventSelection(events, navigation.goTo)
  const [searchOpen, setSearchOpen] = useState(false)
  const [shortcutsOpen, setShortcutsOpen] = useState(false)
  const actions = usePublicTimetableActions(synced, syncedAt)

  useTimetableShortcuts({
    navigation,
    setView,
    openSearch: () => setSearchOpen(true),
    openHelp: () => setShortcutsOpen(true),
  })
  // The tab title follows the calendar once it is known.
  useDocumentTitle(`${calendar.name} - TimeCalendar`)

  return (
    <>
      <TimetableScreenUI>
        <OpenInAppBar />
        <PublicTimetableHeaderUI
          {...actions}
          mobile={mobile}
          name={calendar.name}
          schoolName={calendar.schoolName}
          updatedAt={calendar.lastUpdatedAt ?? syncedAt}
          now={now}
          title={navigation.title}
          view={view}
          onChangeView={setView}
          onPrevious={navigation.previous}
          onNext={navigation.next}
          onToday={navigation.today}
          onSearch={() => setSearchOpen(true)}
          onShowShortcuts={() => setShortcutsOpen(true)}
        />
        <Box component="main" sx={{ flex: 1, minWidth: 0, minHeight: 0 }}>
          <CalendarViewportUI
            events={events}
            view={navigation.timelineView}
            anchorDate={navigation.anchor}
            now={now}
            mobile={mobile}
            showCalendar={false}
            onSelectEvent={selection.openEvent}
            onJumpTo={navigation.goTo}
          />
        </Box>
        <EventDetailSheet
          event={selection.selectedEvent}
          open={selection.open}
          onClose={selection.closeEvent}
        />
        <CourseSearchDialog
          open={searchOpen}
          onClose={() => setSearchOpen(false)}
          events={events}
          now={now}
          onPick={selection.revealEvent}
        />
        <ShortcutsDialogUI
          open={shortcutsOpen}
          onClose={() => setShortcutsOpen(false)}
        />
      </TimetableScreenUI>
      <PrintScheduleViewUI
        title={calendar.name}
        events={events}
        view={navigation.timelineView}
        anchorDate={navigation.anchor}
      />
    </>
  )
}
