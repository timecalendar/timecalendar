import Box from "@mui/material/Box"
import { useCallback, useState } from "react"
import { useAccountScreens } from "@/modules/account/data/accountContext"
import { useEventSelection } from "../../business/useEventSelection"
import { useFocusAfterHiding } from "../../business/useFocusAfterHiding"
import { useFocusFallback } from "../../business/useFocusFallback"
import { useIsMobile } from "../../business/useIsMobile"
import { usePersonalEventForm } from "../../business/usePersonalEventForm"
import { useTaskEditing } from "../../business/useTaskEditing"
import { useTimetableNavigation } from "../../business/useTimetableNavigation"
import { useTimetableShortcuts } from "../../business/useTimetableShortcuts"
import { useWorkspaceDialogs } from "../../business/useWorkspaceDialogs"
import { useWorkspaceEvents } from "../../business/useWorkspaceEvents"
import { useWorkspaceOnboarding } from "../../business/useWorkspaceOnboarding"
import { useWorkspaceSubjects } from "../../business/useWorkspaceSubjects"
import { useWorkspaceStore, workspaceActions } from "../../store/calendarStore"
import type { CalendarViewMode, SavedCalendar } from "../../types"
import { CalendarSidebar } from "../CalendarSidebar/CalendarSidebar"
import { CalendarViewportUI } from "../CalendarViewportUI"
import { NewEventFabUI } from "../PersonalEvents/NewEventFabUI"
import { NoCalendarNoticeUI } from "../PersonalEvents/NoCalendarNoticeUI"
import { PersonalEventDialogs } from "../PersonalEvents/PersonalEventDialogs"
import { PrintScheduleView } from "../PrintScheduleView/PrintScheduleView"
import { StorageStatus } from "../StorageStatus"
import { useGridAhead } from "../TimedCalendarGrid/DownloadedGrid"
import { TimetableScreenUI } from "../TimetableScreenUI"
import { WelcomeEmptyStateUI } from "../WelcomeEmptyState/WelcomeEmptyStateUI"
import { LiveWorkspaceDialogs } from "./LiveWorkspaceDialogs"
import { WorkspaceNotices } from "./WorkspaceNotices"
import { WorkspaceToolbar } from "./WorkspaceToolbar"

/** The workspace once it is read: the timetable, or the first visit. */
export function OpenedWorkspace() {
  const account = useAccountScreens()
  const mobile = useIsMobile()
  useGridAhead(!mobile)
  const preferences = useWorkspaceStore((state) => state.preferences)
  const { setPreferences } = workspaceActions
  const taskEditing = useTaskEditing()
  const workspace = useWorkspaceEvents(taskEditing.edited)
  const { events, calendars, hidden, marks, hasTimetable, showCalendarNames } =
    workspace
  const navigation = useTimetableNavigation({
    events,
    view: preferences.view,
    mobile,
  })
  const selection = useEventSelection(events, navigation.goTo)
  const subjects = useWorkspaceSubjects(workspace.distinctSubjects)
  const dialogs = useWorkspaceDialogs()
  const personalEventForm = usePersonalEventForm()
  const { onAdded } = useWorkspaceOnboarding(navigation)
  const { timetableRef, onHidden } = useFocusAfterHiding(events.once, selection)
  useFocusFallback(timetableRef, dialogs.addDialog.open)
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false)

  const sidebarOpen = mobile ? mobileSidebarOpen : preferences.sidebarOpen
  const setView = useCallback(
    (view: CalendarViewMode) => setPreferences({ view }),
    [setPreferences],
  )
  const toggleSidebar = useCallback(() => {
    if (mobile) setMobileSidebarOpen((open) => !open)
    else
      setPreferences({
        sidebarOpen: !useWorkspaceStore.getState().preferences.sidebarOpen,
      })
  }, [mobile, setPreferences])
  const closeMobileSidebar = useCallback(() => setMobileSidebarOpen(false), [])
  const { openAddDialog } = dialogs
  const openAddSchool = useCallback(
    () => openAddDialog("school"),
    [openAddDialog],
  )
  const openAddAgain = useCallback(
    (calendar: SavedCalendar) =>
      openAddDialog(calendar.schoolId ? "school" : "ical", calendar),
    [openAddDialog],
  )
  const newEvent = () => personalEventForm.openNew(navigation.anchor)

  useTimetableShortcuts({
    navigation,
    setView,
    openSearch: dialogs.openSearch,
    openHelp: dialogs.openShortcuts,
    enabled: hasTimetable,
  })

  return (
    <>
      <TimetableScreenUI>
        <WorkspaceToolbar
          hasTimetable={hasTimetable}
          mobile={mobile}
          view={preferences.view}
          sidebarOpen={sidebarOpen}
          navigation={navigation}
          onToggleSidebar={toggleSidebar}
          onChangeView={setView}
          onShowShortcuts={dialogs.openShortcuts}
          onSearch={dialogs.openSearch}
          onNewEvent={newEvent}
        />
        <WorkspaceNotices withoutStorage={!hasTimetable} />
        {account && <account.AccountNotice />}
        {hasTimetable && calendars.length === 0 && (
          <NoCalendarNoticeUI onAddCalendar={openAddSchool} />
        )}
        <Box sx={{ flex: 1, minHeight: 0, display: "flex" }}>
          {hasTimetable && (
            <CalendarSidebar
              mobile={mobile}
              open={sidebarOpen}
              onClose={closeMobileSidebar}
              anchorDate={navigation.anchor}
              events={events}
              calendars={calendars}
              marks={marks}
              customizedSubjectCount={subjects.customizedCount}
              hiddenCount={hidden.names.length + hidden.classes.length}
              onSelectDate={navigation.goTo}
              onOpenEvent={selection.revealEvent}
              onAddCalendar={openAddSchool}
              onAddAgain={openAddAgain}
              onOpenSubjects={dialogs.openSubjects}
              onOpenHidden={dialogs.openHidden}
              taskCount={workspace.openTaskCount}
              onOpenTasks={dialogs.openTasks}
            />
          )}
          <Box
            component="main"
            ref={timetableRef}
            tabIndex={-1}
            sx={{
              position: "relative",
              flex: 1,
              minWidth: 0,
              minHeight: 0,
              outline: "none",
            }}
          >
            {hasTimetable ? (
              <CalendarViewportUI
                weekEvents={navigation.weekEvents}
                events={events}
                view={navigation.timelineView}
                anchorDate={navigation.anchor}
                mobile={mobile}
                showCalendar={showCalendarNames}
                onSelectEvent={selection.openEvent}
                onJumpTo={navigation.goTo}
              />
            ) : (
              <WelcomeEmptyStateUI
                onAdd={(tab) => dialogs.openAddDialog(tab)}
                onNewEvent={newEvent}
                storageStatus={<StorageStatus />}
              />
            )}
            {hasTimetable && mobile && <NewEventFabUI onClick={newEvent} />}
          </Box>
        </Box>
        <LiveWorkspaceDialogs
          dialogs={dialogs}
          selection={selection}
          subjects={subjects}
          distinctSubjects={workspace.distinctSubjects}
          hidden={hidden}
          events={events}
          tasks={workspace.tasks}
          taskEvents={workspace.taskEvents}
          taskEditing={taskEditing}
          showCalendarNames={showCalendarNames}
          onAdded={onAdded}
          onNewEvent={newEvent}
          onHidden={onHidden}
        />
        <PersonalEventDialogs
          events={events}
          selection={selection}
          form={personalEventForm}
          onPlaced={navigation.goTo}
          mainRef={timetableRef}
          tasks={workspace.tasks}
          taskEditing={taskEditing}
        />
      </TimetableScreenUI>
      {hasTimetable && (
        <PrintScheduleView
          title={workspace.workspaceName}
          events={navigation.weekEvents}
          view={navigation.timelineView}
          anchorDate={navigation.anchor}
          showCalendar={showCalendarNames}
        />
      )}
    </>
  )
}
