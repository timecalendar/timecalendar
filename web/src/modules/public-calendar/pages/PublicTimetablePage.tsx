import Box from "@mui/material/Box"
import { useTheme } from "@mui/material/styles"
import useMediaQuery from "@mui/material/useMediaQuery"
import { useNavigate } from "@tanstack/react-router"
import { startOfDay } from "date-fns"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { toast } from "sonner"
import { CalendarViewport } from "@/modules/calendar/components/CalendarViewport"
import { CourseSearchDialog } from "@/modules/calendar/components/CourseSearchDialog"
import { EventDetailSheet } from "@/modules/calendar/components/EventDetailSheet"
import {
  PrintScheduleView,
  SCREEN_ONLY_CLASS,
} from "@/modules/calendar/components/PrintScheduleView"
import { ShortcutsDialog } from "@/modules/calendar/components/ShortcutsDialog"
import {
  eventInterval,
  findWeekWithEvents,
  formatToolbarTitle,
  shiftAnchor,
  startOfCalendarWeek,
} from "@/modules/calendar/helpers/dateHelpers"
import { exportIcs } from "@/modules/calendar/helpers/exportIcs"
import { useKeyboardShortcuts } from "@/modules/calendar/hooks/useKeyboardShortcuts"
import { useNow } from "@/modules/calendar/hooks/useNow"
import {
  CALENDAR_COLORS,
  isValidCalendarToken,
  mergeVisibleEvents,
} from "@/modules/calendar/store/calendarStore"
import type {
  CalendarViewMode,
  SyncedCalendar,
  WorkspaceEvent,
} from "@/modules/calendar/types"
import { OpenInAppBar } from "../components/OpenInAppBar"
import { PublicTimetableHeader } from "../components/PublicTimetableHeader"
import {
  PublicTimetableError,
  PublicTimetableNotFound,
  PublicTimetableSkeleton,
} from "../components/PublicTimetableStates"
import { usePublicCalendar } from "../data/usePublicCalendar"
import { saveSharedCalendar } from "../helpers/saveToWorkspace"

/**
 * The read-only page behind a share link (`/c/<token>`). The token is checked
 * before anything is fetched and never shown, logged or put in a toast.
 */
export function PublicTimetablePage({ token }: { token: string }) {
  const validToken = isValidCalendarToken(token) ? token : null
  const query = usePublicCalendar(validToken)

  if (!validToken) return <PublicTimetableNotFound />
  if (query.isPending) return <PublicTimetableSkeleton />
  if (query.isError && !query.data)
    return <PublicTimetableError onRetry={() => void query.refetch()} />
  if (!query.data?.synced) return <PublicTimetableNotFound />
  return (
    <PublicTimetable
      synced={query.data.synced}
      syncedAt={query.data.syncedAt}
    />
  )
}

function PublicTimetable({
  synced,
  syncedAt,
}: {
  synced: SyncedCalendar
  syncedAt: string
}) {
  const theme = useTheme()
  const mobile = useMediaQuery(theme.breakpoints.down("md"), { noSsr: true })
  const now = useNow()
  const navigate = useNavigate()
  const { calendar } = synced

  const events = useMemo(
    () =>
      mergeVisibleEvents(
        [
          {
            id: "shared",
            token: calendar.token,
            name: calendar.name,
            color: CALENDAR_COLORS[0],
            visible: true,
          },
        ],
        () => synced.events,
      ),
    [calendar.token, calendar.name, synced.events],
  )

  // Open on this week, or on the nearest week with courses.
  const [anchor, setAnchor] = useState(() => {
    const today = startOfDay(new Date())
    const target = findWeekWithEvents(synced.events, today)
    return target && target.getTime() !== startOfCalendarWeek(today).getTime()
      ? target
      : today
  })
  const [view, setView] = useState<CalendarViewMode>("workWeek")
  const [selected, setSelected] = useState<{
    event: WorkspaceEvent | null
    open: boolean
  }>({ event: null, open: false })
  const [searchOpen, setSearchOpen] = useState(false)
  const [shortcutsOpen, setShortcutsOpen] = useState(false)

  const timelineView: CalendarViewMode =
    mobile && view !== "agenda" ? "day" : view
  const title = useMemo(
    () => formatToolbarTitle(view, anchor, events, mobile),
    [view, anchor, events, mobile],
  )

  const goTo = useCallback((date: Date) => setAnchor(startOfDay(date)), [])
  const openEvent = useCallback(
    (event: WorkspaceEvent) => setSelected({ event, open: true }),
    [],
  )
  const revealEvent = useCallback(
    (event: WorkspaceEvent) => {
      goTo(eventInterval(event).start)
      openEvent(event)
    },
    [goTo, openEvent],
  )
  const shift = (direction: -1 | 1) =>
    setAnchor((current) => shiftAnchor(timelineView, current, direction))

  useKeyboardShortcuts({
    previous: () => shift(-1),
    next: () => shift(1),
    today: () => goTo(new Date()),
    workWeek: () => setView("workWeek"),
    week: () => setView("week"),
    day: () => setView("day"),
    agenda: () => setView("agenda"),
    search: () => setSearchOpen(true),
    help: () => setShortcutsOpen(true),
  })

  const saving = useRef(false)
  const openInWebApp = () => {
    if (saving.current) return
    saving.current = true
    try {
      const { existed } = saveSharedCalendar(synced, syncedAt)
      toast.success(
        existed
          ? `« ${calendar.name} » est déjà dans votre espace`
          : `« ${calendar.name} » ajouté à votre espace`,
      )
      void navigate({ to: "/app" })
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Impossible d’ajouter ce calendrier",
      )
    } finally {
      saving.current = false
    }
  }

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href)
      toast.success("Lien copié")
    } catch {
      toast.error("Impossible de copier le lien")
    }
  }

  // The tab title follows the calendar once it is known.
  useEffect(() => {
    const previous = document.title
    document.title = `${calendar.name} - TimeCalendar`
    return () => {
      document.title = previous
    }
  }, [calendar.name])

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
        <OpenInAppBar />
        <PublicTimetableHeader
          mobile={mobile}
          name={calendar.name}
          schoolName={calendar.schoolName}
          updatedAt={calendar.lastUpdatedAt ?? syncedAt}
          now={now}
          title={title}
          view={view}
          onChangeView={setView}
          onPrevious={() => shift(-1)}
          onNext={() => shift(1)}
          onToday={() => goTo(new Date())}
          onOpenInWebApp={openInWebApp}
          onSearch={() => setSearchOpen(true)}
          onDownload={() => exportIcs(synced.events, { name: calendar.name })}
          onPrint={() => window.print()}
          onCopyLink={() => void copyLink()}
        />
        <Box component="main" sx={{ flex: 1, minWidth: 0, minHeight: 0 }}>
          <CalendarViewport
            events={events}
            view={timelineView}
            anchorDate={anchor}
            now={now}
            mobile={mobile}
            showCalendar={false}
            onSelectEvent={openEvent}
            onJumpTo={goTo}
          />
        </Box>

        <EventDetailSheet
          event={selected.event}
          open={selected.open}
          onClose={() =>
            setSelected((current) => ({ ...current, open: false }))
          }
        />
        <CourseSearchDialog
          open={searchOpen}
          onClose={() => setSearchOpen(false)}
          events={events}
          now={now}
          onPick={revealEvent}
        />
        <ShortcutsDialog
          open={shortcutsOpen}
          onClose={() => setShortcutsOpen(false)}
        />
      </Box>
      <PrintScheduleView
        title={calendar.name}
        events={events}
        view={timelineView}
        anchorDate={anchor}
      />
    </>
  )
}
