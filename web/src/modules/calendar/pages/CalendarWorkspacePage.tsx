import Box from "@mui/material/Box"
import { useTheme } from "@mui/material/styles"
import useMediaQuery from "@mui/material/useMediaQuery"
import { startOfDay } from "date-fns"
import { useCallback, useEffect, useMemo, useState } from "react"
import {
  AddCalendarDialog,
  type AddCalendarTab,
} from "../components/AddCalendarDialog"
import { CalendarSidebar } from "../components/CalendarSidebar"
import { CalendarToolbar } from "../components/CalendarToolbar"
import { CalendarViewport } from "../components/CalendarViewport"
import { CourseSearchDialog } from "../components/CourseSearchDialog"
import { EventDetailSheet } from "../components/EventDetailSheet"
import { findNextCourse } from "../components/NextCourseCard"
import {
  PrintScheduleView,
  SCREEN_ONLY_CLASS,
} from "../components/PrintScheduleView"
import { ShortcutsDialog } from "../components/ShortcutsDialog"
import { SubjectEditorSheet } from "../components/SubjectEditorSheet"
import { SubjectsManagerSheet } from "../components/SubjectsManagerSheet"
import { WelcomeEmptyState } from "../components/WelcomeEmptyState"
import {
  DEMO_CALENDAR_NAME,
  DEMO_SCHOOL_NAME,
  generateDemoEvents,
} from "../data/demoCalendar"
import {
  eventInterval,
  findWeekWithEvents,
  formatToolbarTitle,
  shiftAnchor,
  startOfCalendarWeek,
} from "../helpers/dateHelpers"
import { exportIcs } from "../helpers/exportIcs"
import {
  normalizeSubjectKey,
  type DistinctSubject,
} from "../helpers/subjectOverrides"
import { useCalendarSync } from "../hooks/useCalendarSync"
import { useKeyboardShortcuts } from "../hooks/useKeyboardShortcuts"
import { useNow } from "../hooks/useNow"
import { useWorkspace, WorkspaceProvider } from "../hooks/useWorkspace"
import {
  applyWorkspaceOverrides,
  collectDistinctSubjects,
  DEMO_TOKEN,
  extractCalendarToken,
  mergeVisibleEvents,
} from "../store/calendarStore"
import type {
  CalendarViewMode,
  SavedCalendar,
  SyncedCalendar,
  WorkspaceEvent,
} from "../types"

const IMPORT_HASH = /^#import=([A-Za-z0-9_-]{6,128})$/

/** A `/c/<token>` link lands here as `/app#import=<token>`. */
const readSharedImport = () =>
  typeof window === "undefined"
    ? null
    : extractCalendarToken(IMPORT_HASH.exec(window.location.hash)?.[1] ?? "")

type DialogState = {
  open: boolean
  tab: AddCalendarTab
  shared: string
  /** Remounts the dialog (fresh forms) each time it opens. */
  session: number
}

export function CalendarWorkspacePage() {
  return (
    <WorkspaceProvider>
      <CalendarWorkspace />
    </WorkspaceProvider>
  )
}

function CalendarWorkspace() {
  const [workspace, store] = useWorkspace()
  const { calendars, eventCache, preferences, subjects, examOverrides } =
    workspace
  const theme = useTheme()
  const mobile = useMediaQuery(theme.breakpoints.down("md"), { noSsr: true })
  const now = useNow()

  const [anchor, setAnchor] = useState(() => startOfDay(new Date()))
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false)
  const [selected, setSelected] = useState<{
    event: WorkspaceEvent | null
    open: boolean
  }>({ event: null, open: false })
  const [shortcutsOpen, setShortcutsOpen] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const [subjectsManagerOpen, setSubjectsManagerOpen] = useState(false)
  const [editingSubjectKey, setEditingSubjectKey] = useState<string | null>(
    null,
  )
  const [dialog, setDialog] = useState<DialogState>(() => {
    const shared = readSharedImport()
    return shared
      ? { open: true, tab: "shared", shared, session: 1 }
      : { open: false, tab: "school", shared: "", session: 0 }
  })

  // The shared token has been read: keep it out of the address bar.
  useEffect(() => {
    if (IMPORT_HASH.test(window.location.hash))
      window.history.replaceState(
        window.history.state,
        "",
        window.location.pathname + window.location.search,
      )
  }, [])

  const sync = useCalendarSync(calendars, store)

  const [demoEvents] = useState(() => generateDemoEvents(new Date()))
  const rawEvents = useMemo(
    () =>
      mergeVisibleEvents(calendars, (calendar) =>
        calendar.isDemo
          ? demoEvents
          : (eventCache[calendar.token]?.events ?? []),
      ),
    [calendars, eventCache, demoEvents],
  )
  const events = useMemo(
    () => applyWorkspaceOverrides(rawEvents, subjects, examOverrides),
    [rawEvents, subjects, examOverrides],
  )
  const distinctSubjects = useMemo(
    () => collectDistinctSubjects(rawEvents, subjects, examOverrides),
    [rawEvents, subjects, examOverrides],
  )
  const subjectByKey = useMemo(
    () => new Map(distinctSubjects.map((subject) => [subject.key, subject])),
    [distinctSubjects],
  )
  const customizedSubjectCount = useMemo(
    () => distinctSubjects.filter((subject) => subject.isCustomized).length,
    [distinctSubjects],
  )

  const selectedEvent = useMemo(() => {
    if (!selected.event) return null
    return (
      events.find((item) => item.key === selected.event?.key) ?? selected.event
    )
  }, [events, selected.event])
  const selectedSubjectOccurrenceCount = useMemo(() => {
    if (!selectedEvent) return 1
    const key = normalizeSubjectKey(
      selectedEvent.originalTitle ?? selectedEvent.title,
    )
    return key ? (subjectByKey.get(key)?.occurrences ?? 1) : 1
  }, [selectedEvent, subjectByKey])
  const editingSubject: DistinctSubject | null = editingSubjectKey
    ? (subjectByKey.get(editingSubjectKey) ?? null)
    : null

  const view = preferences.view
  const timelineView: CalendarViewMode =
    mobile && view !== "agenda" ? "day" : view
  const hasCalendars = calendars.length > 0
  const showCalendarNames = calendars.filter((c) => c.visible).length > 1

  const title = useMemo(
    () => formatToolbarTitle(view, anchor, events, mobile),
    [mobile, view, anchor, events],
  )

  const nextCourse = useMemo(() => findNextCourse(events, now), [events, now])

  const openEvent = useCallback((event: WorkspaceEvent) => {
    setSelected({ event, open: true })
  }, [])
  const closeEvent = useCallback(
    () => setSelected((current) => ({ ...current, open: false })),
    [],
  )

  const goTo = useCallback((date: Date) => setAnchor(startOfDay(date)), [])
  const setView = (next: CalendarViewMode) =>
    store.setPreferences({ view: next })

  const openDialog = (tab: AddCalendarTab, shared = "") =>
    setDialog((current) => ({
      open: true,
      tab,
      shared,
      session: current.session + 1,
    }))

  const tryDemo = () => {
    store.addCalendar({
      token: DEMO_TOKEN,
      name: DEMO_CALENDAR_NAME,
      schoolName: DEMO_SCHOOL_NAME,
      color: "#E91E63",
      isDemo: true,
    })
    goTo(new Date())
  }

  const onAdded = (_calendar: SavedCalendar, synced: SyncedCalendar | null) => {
    if (!synced || synced.events.length === 0) return
    // Land on the new calendar's courses when this week has none.
    const target = findWeekWithEvents(synced.events, anchor)
    if (target && target.getTime() !== startOfCalendarWeek(anchor).getTime())
      goTo(target)
  }

  const toggleSidebar = () => {
    if (mobile) setMobileSidebarOpen((open) => !open)
    else store.setPreferences({ sidebarOpen: !preferences.sidebarOpen })
  }

  useKeyboardShortcuts(
    {
      previous: () =>
        setAnchor((current) => shiftAnchor(timelineView, current, -1)),
      next: () => setAnchor((current) => shiftAnchor(timelineView, current, 1)),
      today: () => goTo(new Date()),
      workWeek: () => setView("workWeek"),
      week: () => setView("week"),
      day: () => setView("day"),
      agenda: () => setView("agenda"),
      search: () => setSearchOpen(true),
      help: () => setShortcutsOpen(true),
    },
    hasCalendars,
  )

  // Search, the next course card: show the course's day, then its details.
  const revealEvent = useCallback(
    (event: WorkspaceEvent) => {
      goTo(eventInterval(event).start)
      openEvent(event)
    },
    [goTo, openEvent],
  )

  const visibleCalendars = calendars.filter((calendar) => calendar.visible)
  const exportVisible = () =>
    exportIcs(events, {
      name:
        visibleCalendars.length === 1
          ? visibleCalendars[0]!.name
          : "Mon emploi du temps",
    })
  const exportCalendar = (calendar: SavedCalendar) => {
    const raw = calendar.isDemo
      ? demoEvents
      : (eventCache[calendar.token]?.events ?? [])
    const merged = mergeVisibleEvents(
      [{ ...calendar, visible: true }],
      () => raw,
    )
    exportIcs(applyWorkspaceOverrides(merged, subjects, examOverrides), {
      name: calendar.name,
    })
  }

  const content = hasCalendars ? (
    <CalendarViewport
      events={events}
      view={timelineView}
      anchorDate={anchor}
      now={now}
      mobile={mobile}
      showCalendar={showCalendarNames}
      onSelectEvent={openEvent}
      onJumpTo={goTo}
    />
  ) : (
    <WelcomeEmptyState onAdd={(tab) => openDialog(tab)} onTryDemo={tryDemo} />
  )

  return (
    <>
      <Box
        className={SCREEN_ONLY_CLASS}
        sx={{
          height: "100dvh",
          display: "flex",
          flexDirection: "column",
          bgcolor: "calendar.canvas",
          overflow: "hidden",
        }}
      >
        <CalendarToolbar
          hasCalendars={hasCalendars}
          mobile={mobile}
          title={title}
          view={view}
          sidebarOpen={mobile ? mobileSidebarOpen : preferences.sidebarOpen}
          onToggleSidebar={toggleSidebar}
          onPrevious={() =>
            setAnchor((current) => shiftAnchor(timelineView, current, -1))
          }
          onNext={() =>
            setAnchor((current) => shiftAnchor(timelineView, current, 1))
          }
          onToday={() => goTo(new Date())}
          onChangeView={setView}
          onAddCalendar={() => openDialog("school")}
          onShowShortcuts={() => setShortcutsOpen(true)}
          onSearch={() => setSearchOpen(true)}
          onExport={exportVisible}
          onPrint={() => window.print()}
          sync={{
            visible: sync.hasRemoteCalendars,
            fetching: sync.isFetching,
            error: sync.isError,
            lastSyncedAt: sync.lastSyncedAt,
            onRefresh: () => void sync.refetch(),
          }}
        />
        <Box sx={{ flex: 1, minHeight: 0, display: "flex" }}>
          {hasCalendars && (
            <CalendarSidebar
              mobile={mobile}
              open={mobile ? mobileSidebarOpen : preferences.sidebarOpen}
              onClose={() => setMobileSidebarOpen(false)}
              anchorDate={anchor}
              now={now}
              events={events}
              calendars={calendars}
              nextCourse={nextCourse}
              examOverrides={examOverrides}
              customizedSubjectCount={customizedSubjectCount}
              store={store}
              onSelectDate={goTo}
              onOpenEvent={revealEvent}
              onAddCalendar={() => openDialog("school")}
              onOpenSubjects={() => setSubjectsManagerOpen(true)}
              onExportCalendar={exportCalendar}
            />
          )}
          <Box component="main" sx={{ flex: 1, minWidth: 0, minHeight: 0 }}>
            {content}
          </Box>
        </Box>

        <EventDetailSheet
          event={selectedEvent}
          open={selected.open}
          onClose={closeEvent}
          store={store}
          examOverrides={examOverrides}
          occurrenceCount={selectedSubjectOccurrenceCount}
          onCustomizeSubject={(event) => {
            const key = normalizeSubjectKey(event.originalTitle ?? event.title)
            if (key) setEditingSubjectKey(key)
          }}
        />
        <SubjectsManagerSheet
          open={subjectsManagerOpen}
          subjects={distinctSubjects}
          store={store}
          onSelectSubject={(subject) => setEditingSubjectKey(subject.key)}
          onClose={() => setSubjectsManagerOpen(false)}
        />
        <SubjectEditorSheet
          subject={editingSubject}
          open={editingSubject !== null}
          store={store}
          onClose={() => setEditingSubjectKey(null)}
        />
        <ShortcutsDialog
          open={shortcutsOpen}
          onClose={() => setShortcutsOpen(false)}
        />
        <AddCalendarDialog
          key={dialog.session}
          open={dialog.open}
          initialTab={dialog.tab}
          initialShared={dialog.shared}
          store={store}
          onClose={() => setDialog((current) => ({ ...current, open: false }))}
          onAdded={onAdded}
        />
        <CourseSearchDialog
          open={searchOpen}
          onClose={() => setSearchOpen(false)}
          events={events}
          now={now}
          onPick={revealEvent}
          showCalendar={showCalendarNames}
        />
      </Box>
      {hasCalendars && (
        <PrintScheduleView
          title={
            visibleCalendars.length === 1
              ? visibleCalendars[0]!.name
              : "Mon emploi du temps"
          }
          events={events}
          view={timelineView}
          anchorDate={anchor}
          showCalendar={showCalendarNames}
        />
      )}
    </>
  )
}
