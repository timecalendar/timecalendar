import { isSameDay } from "date-fns"
import { useCallback, useEffect, useMemo, useState } from "react"
import type { OpenDate } from "@timecalendar/client-core/events"
import { useWorkspaceStore } from "../store/calendarStore"
import type { WorkspaceEvent } from "../types"
import { hasTwin } from "./classMarks"
import { eventInterval, viewRange } from "./dateHelpers"
import { datesInRange, eventAtDate, type TimetableEvents } from "./eventDates"

/**
 * What is selected, as it is now. An event of the student is known by its id, and one of
 * its dates by its day too. Nothing once it is gone: another date is not that one.
 */
function latestOf(
  events: TimetableEvents,
  selected: WorkspaceEvent,
): WorkspaceEvent | undefined {
  const { key, personalId: id, day } = selected
  if (id === undefined) return events.once.find((event) => event.key === key)
  const shownOn = eventInterval(selected).start
  const isOnThatDay = ({ start }: WorkspaceEvent) => isSameDay(start, shownOn)
  const latest = eventAtDate(events, { id, day })
  const isOnce = latest?.personalId === id && latest.day === undefined
  if (day !== undefined)
    // It repeats no more: it is still that date when it stayed on its day.
    return isOnce && latest && !isOnThatDay(latest) ? undefined : latest
  if (isOnce || !latest) return latest
  // It became a series elsewhere: the details stay on the day that was open.
  return datesInRange(events, viewRange("day", shownOn)).find(
    (date) => date.personalId === id && isOnThatDay(date),
  )
}

type Selected = {
  event: WorkspaceEvent | null
  open: boolean
  /** Counts the openings: what the details hold goes away with its own. */
  session: number
  /** The name that an edit gave to the date, until the timetable has it. */
  next?: OpenDate | undefined
}

/**
 * How long a date can be missing before its details close. An edit writes several tables,
 * and the timetable hears of each on its own: a date can be hidden just before the event
 * that takes its place is there.
 */
const GONE_AFTER_MS = 500

const findNext = (events: TimetableEvents, { next }: Selected) =>
  next && eventAtDate(events, { id: next.event, day: next.day ?? undefined })

/**
 * The course shown in the detail sheet. The sheet keeps its event while it
 * closes, and follows the event's latest version (a renamed subject, an exam
 * override) while it is open. It closes when an event of the student is
 * removed, or when its day shows no more.
 */
export function useEventSelection(
  events: TimetableEvents,
  goTo: (date: Date) => void,
) {
  const [selected, setSelected] = useState<Selected>({
    event: null,
    open: false,
    session: 0,
  })

  const { selectedEvent, isGone, moved } = useMemo(() => {
    const { event } = selected
    if (!event) return { selectedEvent: null, isGone: false, moved: undefined }
    const next = findNext(events, selected)
    const latest = next ?? latestOf(events, event)
    const isMoved =
      latest?.personalId !== undefined &&
      latest.personalId === event.personalId &&
      (latest.day !== event.day || latest.start !== event.start)
    return {
      // The next change is about this day, and this name of its date.
      moved: next || isMoved ? latest : undefined,
      selectedEvent: latest ? { ...latest, hadTwin: event.hadTwin } : event,
      isGone: !latest && event.personalId !== undefined,
    }
  }, [events, selected])

  if (moved) {
    // An undo gives the date its first name again: the details keep it when it still leads
    // to the same date.
    const { event } = selected
    const isSame = event && latestOf(events, event)?.key === moved.key
    const isKept = selected.next !== undefined && isSame
    setSelected({
      ...selected,
      event: isKept ? event : moved,
      next: undefined,
    })
  }

  const closeEvent = useCallback(
    () => setSelected((current) => ({ ...current, open: false })),
    [],
  )
  // Removed in another tab: an undo there must not open the details again here.
  const isClosing = isGone && selected.open
  useEffect(() => {
    if (!isClosing) return
    const timer = setTimeout(closeEvent, GONE_AFTER_MS)
    return () => clearTimeout(timer)
  }, [isClosing, closeEvent])

  const openEvent = useCallback((event: WorkspaceEvent) => {
    const { calendars, eventCache } = useWorkspaceStore.getState()
    const opened =
      event.personalId === undefined
        ? { ...event, hadTwin: hasTwin(event, calendars, eventCache) }
        : event
    setSelected(({ session }) => ({
      event: opened,
      open: true,
      session: session + 1,
    }))
  }, [])
  const follow = useCallback(
    (next: OpenDate | null) =>
      setSelected((current) => ({
        ...current,
        open: current.open && next !== null,
        next: next ?? undefined,
      })),
    [],
  )
  // Search, the next course card: show the course's day, then its details.
  const revealEvent = useCallback(
    (event: WorkspaceEvent) => {
      goTo(eventInterval(event).start)
      openEvent(event)
    },
    [goTo, openEvent],
  )

  return {
    selectedEvent,
    open: selected.open,
    session: selected.session,
    /** The date is not there, and its details are about to close. */
    isGone,
    /** After an edit of the open date: where it is now. Null closes its details. */
    follow,
    openEvent,
    closeEvent,
    revealEvent,
  }
}

export type EventSelection = ReturnType<typeof useEventSelection>
