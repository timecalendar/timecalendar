import EventAvailableRounded from "@mui/icons-material/EventAvailableRounded"
import Box from "@mui/material/Box"
import CircularProgress from "@mui/material/CircularProgress"
import Typography from "@mui/material/Typography"
import { useTheme } from "@mui/material/styles"
import useMediaQuery from "@mui/material/useMediaQuery"
import { startOfDay } from "date-fns"
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react"
import {
  AddCalendarDialog,
  type AddCalendarTab,
} from "../components/AddCalendarDialog"
import { AgendaView } from "../components/AgendaView"
import { CalendarSidebar } from "../components/CalendarSidebar"
import { CalendarToolbar } from "../components/CalendarToolbar"
import { EventDetailSheet } from "../components/EventDetailSheet"
import { MobileDayView } from "../components/MobileDayView"
import { findNextCourse } from "../components/NextCourseCard"
import { ShortcutsDialog } from "../components/ShortcutsDialog"
import { WeekJumpButton } from "../components/WeekJumpButton"
import { WelcomeEmptyState } from "../components/WelcomeEmptyState"
import {
  DEMO_CALENDAR_NAME,
  DEMO_SCHOOL_NAME,
  generateDemoEvents,
} from "../data/demoCalendar"
import {
  computeWorkWeekHiddenDays,
  eventsInRange,
  findWeekWithEvents,
  formatMonthTitle,
  formatViewTitle,
  shiftAnchor,
  startOfCalendarWeek,
  viewRange,
  weekRange,
} from "../helpers/dateHelpers"
import { useCalendarSync } from "../hooks/useCalendarSync"
import { useKeyboardShortcuts } from "../hooks/useKeyboardShortcuts"
import { useNow } from "../hooks/useNow"
import { useWorkspace, WorkspaceProvider } from "../hooks/useWorkspace"
import {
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

// FullCalendar loads with the desktop grid only: phones and the agenda never
// download it.
const TimedCalendarGrid = lazy(() =>
  import("../components/TimedCalendarGrid").then((module) => ({
    default: module.TimedCalendarGrid,
  })),
)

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
  const { calendars, eventCache, preferences } = workspace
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
  const events = useMemo(
    () =>
      mergeVisibleEvents(calendars, (calendar) =>
        calendar.isDemo
          ? demoEvents
          : (eventCache[calendar.token]?.events ?? []),
      ),
    [calendars, eventCache, demoEvents],
  )

  const view = preferences.view
  const timelineView: CalendarViewMode =
    mobile && view !== "agenda" ? "day" : view
  const hasCalendars = calendars.length > 0
  const showCalendarNames = calendars.filter((c) => c.visible).length > 1

  const title = useMemo(() => {
    if (mobile)
      return view === "agenda"
        ? formatViewTitle("week", anchor)
        : formatMonthTitle(anchor)
    const hidden =
      view === "workWeek"
        ? computeWorkWeekHiddenDays(
            eventsInRange(events, weekRange(anchor)),
            anchor,
          )
        : []
    return formatViewTitle(view === "agenda" ? "week" : view, anchor, hidden)
  }, [mobile, view, anchor, events])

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
      help: () => setShortcutsOpen(true),
    },
    hasCalendars,
  )

  const visibleRangeEmpty =
    hasCalendars &&
    timelineView !== "agenda" &&
    !mobile &&
    eventsInRange(events, viewRange(timelineView, anchor)).length === 0
  const emptyJumpTarget = visibleRangeEmpty
    ? findWeekWithEvents(events, anchor)
    : null

  let content
  if (!hasCalendars) {
    content = (
      <WelcomeEmptyState onAdd={(tab) => openDialog(tab)} onTryDemo={tryDemo} />
    )
  } else if (timelineView === "agenda") {
    content = (
      <AgendaView
        events={events}
        anchorDate={anchor}
        now={now}
        onSelectEvent={openEvent}
        onJumpTo={goTo}
        showCalendar={showCalendarNames}
      />
    )
  } else if (mobile) {
    content = (
      <MobileDayView
        events={events}
        anchorDate={anchor}
        now={now}
        onSelectDate={goTo}
        onSelectEvent={openEvent}
        showCalendar={showCalendarNames}
      />
    )
  } else {
    content = (
      <Box sx={{ position: "relative", height: "100%" }}>
        <Suspense
          fallback={
            <Box sx={{ display: "grid", placeItems: "center", height: "100%" }}>
              <CircularProgress
                size={28}
                aria-label="Chargement du calendrier"
              />
            </Box>
          }
        >
          <TimedCalendarGrid
            events={events}
            view={timelineView}
            anchorDate={anchor}
            displayTimeZone="local"
            onSelectEvent={openEvent}
          />
        </Suspense>
        {visibleRangeEmpty && (
          <Box
            role="status"
            sx={(t) => {
              const { palette } = t.vars ?? t
              return {
                position: "absolute",
                left: "50%",
                bottom: 24,
                transform: "translateX(-50%)",
                zIndex: 5,
                display: "flex",
                alignItems: "center",
                gap: 3,
                px: 4,
                py: 2.5,
                borderRadius: `${t.design.radius.lg}px`,
                border: `1px solid ${palette.border.default}`,
                bgcolor: palette.bg.raised,
                boxShadow: palette.elevation.md,
                whiteSpace: "nowrap",
              }
            }}
          >
            <EventAvailableRounded
              sx={{ color: "text.secondary" }}
              aria-hidden
            />
            <Typography variant="body2" sx={{ fontWeight: 600 }}>
              {timelineView === "day"
                ? "Aucun cours ce jour-là"
                : "Aucun cours cette semaine"}
            </Typography>
            {emptyJumpTarget &&
              emptyJumpTarget.getTime() !==
                startOfCalendarWeek(anchor).getTime() && (
                <WeekJumpButton target={emptyJumpTarget} onJump={goTo} />
              )}
          </Box>
        )}
      </Box>
    )
  }

  return (
    <Box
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
            store={store}
            onSelectDate={goTo}
            onOpenEvent={(event) => {
              goTo(new Date(event.start))
              openEvent(event)
            }}
            onAddCalendar={() => openDialog("school")}
          />
        )}
        <Box component="main" sx={{ flex: 1, minWidth: 0, minHeight: 0 }}>
          {content}
        </Box>
      </Box>

      <EventDetailSheet
        event={selected.event}
        open={selected.open}
        onClose={closeEvent}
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
    </Box>
  )
}
