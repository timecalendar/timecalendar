"use client"

import { useQuery } from "@tanstack/react-query"
import { useEffect, useState } from "react"
import { toast } from "react-toastify"
import { EventDetailDialog } from "@/modules/public-calendar/components/EventDetailDialog.tsx"
import { MobileAgenda } from "@/modules/public-calendar/components/MobileAgenda.tsx"
import { OpenInAppBar } from "@/modules/public-calendar/components/OpenInAppBar.tsx"
import { TimetableHeader } from "@/modules/public-calendar/components/TimetableHeader.tsx"
import {
  EmptyWeekState,
  ErrorState,
  NotFoundState,
  TimetableSkeleton,
} from "@/modules/public-calendar/components/TimetableStates.tsx"
import { WeekGrid } from "@/modules/public-calendar/components/WeekGrid.tsx"
import { fetchPublicTimetable } from "@/modules/public-calendar/data/fetch-public-timetable.ts"
import {
  addDays,
  DAYS_PER_WEEK,
  fromDayKey,
  isSameDay,
  startOfWeek,
  toDayKey,
} from "@/modules/public-calendar/helpers/dates.ts"
import { downloadIcsFile } from "@/modules/public-calendar/helpers/download.ts"
import {
  buildIcsCalendar,
  icsFileName,
} from "@/modules/public-calendar/helpers/ics.ts"
import { findNextWeekWithEvents } from "@/modules/public-calendar/helpers/next-week.ts"
import type {
  PublicTimetable,
  TimetableEvent,
} from "@/modules/public-calendar/helpers/types.ts"
import {
  eventsInRange,
  eventsOnDay,
  gridBounds,
  visibleWeekDays,
  weekDays,
} from "@/modules/public-calendar/helpers/week-layout.ts"
import { useNow } from "@/modules/public-calendar/hooks/useNow.ts"

const STALE_TIME_MS = 5 * 60_000

export function PublicTimetableView({ token }: { token: string }) {
  const now = useNow()
  const query = useQuery({
    queryKey: ["public-timetable", token],
    queryFn: ({ signal }) => fetchPublicTimetable(token, signal),
    staleTime: STALE_TIME_MS,
    refetchOnWindowFocus: false,
    retry: false,
  })

  if (query.isPending || now === null) return <TimetableSkeleton />
  if (query.isError || query.data.status === "error") {
    return (
      <ErrorState
        onRetry={() => void query.refetch()}
        retrying={query.isFetching}
      />
    )
  }
  if (query.data.status === "not-found") return <NotFoundState />
  return <Timetable timetable={query.data.timetable} now={new Date(now)} />
}

function defaultDayOfWeek(
  weekStart: Date,
  weekEvents: TimetableEvent[],
  now: Date,
): Date {
  const days = weekDays(weekStart)
  return (
    days.find((day) => isSameDay(day, now)) ??
    days.find((day) => eventsOnDay(weekEvents, day).length > 0) ??
    weekStart
  )
}

function Timetable({
  timetable,
  now,
}: {
  timetable: PublicTimetable
  now: Date
}) {
  const { calendar, events } = timetable
  /** `null` follows the current week. */
  const [weekKey, setWeekKey] = useState<string | null>(null)
  const [dayKey, setDayKey] = useState<string | null>(null)
  const [dialogEvent, setDialogEvent] = useState<TimetableEvent | null>(null)
  const [dialogOpen, setDialogOpen] = useState(false)

  const currentWeekStart = startOfWeek(now)
  const weekStart =
    (weekKey !== null ? fromDayKey(weekKey) : null) ?? currentWeekStart
  const weekStartTime = weekStart.getTime()
  const isCurrentWeek = isSameDay(weekStart, currentWeekStart)

  const weekEvents = eventsInRange(
    events,
    weekStart,
    addDays(weekStart, DAYS_PER_WEEK),
  )
  const days = visibleWeekDays(weekStart, weekEvents)
  const bounds = gridBounds(weekStart, weekEvents)
  const nextWeekWithEvents =
    weekEvents.length === 0 ? findNextWeekWithEvents(events, weekStart) : null

  const requestedDay = dayKey !== null ? fromDayKey(dayKey) : null
  const selectedDay =
    requestedDay &&
    requestedDay >= weekStart &&
    requestedDay < addDays(weekStart, DAYS_PER_WEEK)
      ? requestedDay
      : defaultDayOfWeek(weekStart, weekEvents, now)

  const goToWeek = (target: Date) => {
    const targetWeek = startOfWeek(target)
    setWeekKey(
      isSameDay(targetWeek, currentWeekStart) ? null : toDayKey(targetWeek),
    )
    setDayKey(null)
  }
  const goToRelativeWeek = (offset: number) =>
    goToWeek(addDays(weekStart, offset * DAYS_PER_WEEK))
  const goToToday = () => {
    setWeekKey(null)
    setDayKey(null)
  }
  const selectDay = (day: Date) => {
    const targetWeek = startOfWeek(day)
    setWeekKey(
      isSameDay(targetWeek, currentWeekStart) ? null : toDayKey(targetWeek),
    )
    setDayKey(toDayKey(day))
  }

  // ← / → switch weeks on a keyboard, unless the dialog or a field has focus.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (dialogOpen || event.altKey || event.ctrlKey || event.metaKey) return
      const target = event.target as HTMLElement | null
      if (target?.closest("input, textarea, select, [contenteditable]")) return
      if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        const offset = event.key === "ArrowLeft" ? -1 : 1
        const start = startOfWeek(new Date(weekStartTime))
        const targetWeek = addDays(start, offset * DAYS_PER_WEEK)
        setWeekKey(toDayKey(targetWeek))
        setDayKey(null)
      }
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [dialogOpen, weekStartTime])

  const openEvent = (event: TimetableEvent) => {
    setDialogEvent(event)
    setDialogOpen(true)
  }

  const download = (selection: readonly TimetableEvent[], name: string) => {
    const ics = buildIcsCalendar(selection, {
      calendarName: calendar.name,
      generatedAt: new Date(),
    })
    downloadIcsFile(ics, icsFileName(name))
  }

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href)
      toast.success("Lien copié dans le presse-papiers", {
        toastId: "copy-link",
      })
    } catch {
      toast.error("Impossible de copier le lien", { toastId: "copy-link" })
    }
  }

  return (
    <div lang="fr" className="min-h-screen bg-[#f8f6f7] pb-32">
      <TimetableHeader
        calendar={calendar}
        weekStart={weekStart}
        isCurrentWeek={isCurrentWeek}
        onPreviousWeek={() => goToRelativeWeek(-1)}
        onToday={goToToday}
        onNextWeek={() => goToRelativeWeek(1)}
        onDownload={() => download(events, calendar.name)}
        onCopyLink={() => void copyLink()}
      />

      <main className="mx-auto max-w-7xl px-3 py-4 md:px-6 md:py-6">
        {weekEvents.length === 0 ? (
          <div className="py-6 md:py-16">
            <EmptyWeekState
              nextWeekStart={nextWeekWithEvents}
              onJumpToWeek={goToWeek}
            />
          </div>
        ) : (
          <>
            <div className="hidden md:block">
              <WeekGrid
                days={days}
                events={weekEvents}
                bounds={bounds}
                now={now}
                onSelectEvent={openEvent}
              />
            </div>
            <div className="md:hidden">
              <MobileAgenda
                weekStart={weekStart}
                weekEvents={weekEvents}
                selectedDay={selectedDay}
                now={now}
                onSelectDay={selectDay}
                onSelectEvent={openEvent}
              />
            </div>
          </>
        )}
      </main>

      <OpenInAppBar />

      <EventDetailDialog
        event={dialogEvent}
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        onDownload={(event) => download([event], event.title)}
      />
    </div>
  )
}
