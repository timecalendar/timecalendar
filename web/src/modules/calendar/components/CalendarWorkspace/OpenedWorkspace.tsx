import Box from "@mui/material/Box"
import { useMemo, useState } from "react"
import { collectGoneExams } from "../../business/hiddenClasses"
import { useEventSelection } from "../../business/useEventSelection"
import { useFocusAfterHiding } from "../../business/useFocusAfterHiding"
import { useIsMobile } from "../../business/useIsMobile"
import { useNow } from "../../business/useNow"
import { useTimetableNavigation } from "../../business/useTimetableNavigation"
import { useTimetableShortcuts } from "../../business/useTimetableShortcuts"
import { useWorkspaceDialogs } from "../../business/useWorkspaceDialogs"
import { useWorkspaceEvents } from "../../business/useWorkspaceEvents"
import { useWorkspaceOnboarding } from "../../business/useWorkspaceOnboarding"
import { useWorkspaceSubjects } from "../../business/useWorkspaceSubjects"
import { useWorkspaceStore, workspaceActions } from "../../store/calendarStore"
import type { CalendarViewMode } from "../../types"
import { CalendarSidebar } from "../CalendarSidebar/CalendarSidebar"
import { CalendarViewportUI } from "../CalendarViewportUI"
import { PrintScheduleViewUI } from "../PrintScheduleView/PrintScheduleViewUI"
import { StorageStatus } from "../StorageStatus"
import { TimetableScreenUI } from "../TimetableScreenUI"
import { WelcomeEmptyStateUI } from "../WelcomeEmptyState/WelcomeEmptyStateUI"
import { WorkspaceDialogs } from "./WorkspaceDialogs"
import { WorkspaceNotices } from "./WorkspaceNotices"
import { WorkspaceToolbar } from "./WorkspaceToolbar"

/** The workspace once it is read: the timetable, or the first visit. */
export function OpenedWorkspace() {
  const mobile = useIsMobile()
  const now = useNow()
  const preferences = useWorkspaceStore((state) => state.preferences)
  const { setPreferences } = workspaceActions
  const workspace = useWorkspaceEvents()
  const { events, calendars, hidden, marks, showCalendarNames } = workspace
  const goneExams = useMemo(() => collectGoneExams(marks, now), [marks, now])
  const navigation = useTimetableNavigation({
    events,
    view: preferences.view,
    mobile,
  })
  const selection = useEventSelection(events, navigation.goTo)
  const subjects = useWorkspaceSubjects(workspace.distinctSubjects)
  const dialogs = useWorkspaceDialogs()
  const { onAdded } = useWorkspaceOnboarding(navigation)
  const { timetableRef, onHidden } = useFocusAfterHiding(events, selection)
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false)

  const hasCalendars = calendars.length > 0
  const sidebarOpen = mobile ? mobileSidebarOpen : preferences.sidebarOpen
  const setView = (view: CalendarViewMode) => setPreferences({ view })
  const toggleSidebar = () => {
    if (mobile) setMobileSidebarOpen((open) => !open)
    else setPreferences({ sidebarOpen: !preferences.sidebarOpen })
  }

  useTimetableShortcuts({
    navigation,
    setView,
    openSearch: dialogs.openSearch,
    openHelp: dialogs.openShortcuts,
    enabled: hasCalendars,
  })

  return (
    <>
      <TimetableScreenUI>
        <WorkspaceToolbar
          hasCalendars={hasCalendars}
          mobile={mobile}
          view={preferences.view}
          sidebarOpen={sidebarOpen}
          navigation={navigation}
          onToggleSidebar={toggleSidebar}
          onChangeView={setView}
          onShowShortcuts={dialogs.openShortcuts}
          onSearch={dialogs.openSearch}
        />
        <WorkspaceNotices withoutStorage={!hasCalendars} />
        <Box sx={{ flex: 1, minHeight: 0, display: "flex" }}>
          {hasCalendars && (
            <CalendarSidebar
              mobile={mobile}
              open={sidebarOpen}
              onClose={() => setMobileSidebarOpen(false)}
              anchorDate={navigation.anchor}
              now={now}
              events={events}
              calendars={calendars}
              goneExams={goneExams}
              customizedSubjectCount={subjects.customizedCount}
              hiddenCount={hidden.names.length + hidden.classes.length}
              onSelectDate={navigation.goTo}
              onOpenEvent={selection.revealEvent}
              onAddCalendar={() => dialogs.openAddDialog("school")}
              onOpenSubjects={dialogs.openSubjects}
              onOpenHidden={dialogs.openHidden}
            />
          )}
          <Box
            component="main"
            ref={timetableRef}
            tabIndex={-1}
            sx={{ flex: 1, minWidth: 0, minHeight: 0, outline: "none" }}
          >
            {hasCalendars ? (
              <CalendarViewportUI
                events={events}
                view={navigation.timelineView}
                anchorDate={navigation.anchor}
                now={now}
                mobile={mobile}
                showCalendar={showCalendarNames}
                onSelectEvent={selection.openEvent}
                onJumpTo={navigation.goTo}
              />
            ) : (
              <WelcomeEmptyStateUI
                onAdd={(tab) => dialogs.openAddDialog(tab)}
                storageStatus={<StorageStatus />}
              />
            )}
          </Box>
        </Box>
        <WorkspaceDialogs
          dialogs={dialogs}
          selection={selection}
          subjects={subjects}
          distinctSubjects={workspace.distinctSubjects}
          hidden={hidden}
          events={events}
          now={now}
          showCalendarNames={showCalendarNames}
          onAdded={onAdded}
          onHidden={onHidden}
        />
      </TimetableScreenUI>
      {hasCalendars && (
        <PrintScheduleViewUI
          title={workspace.workspaceName}
          events={events}
          view={navigation.timelineView}
          anchorDate={navigation.anchor}
          showCalendar={showCalendarNames}
        />
      )}
    </>
  )
}
