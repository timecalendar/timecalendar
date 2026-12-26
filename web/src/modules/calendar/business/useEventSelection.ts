import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { isSameSeen, type SeenDate } from "@timecalendar/client-core/events"
import { useWorkspaceStore } from "../store/calendarStore"
import type { WorkspaceEvent } from "../types"
import { hasTwin } from "./classMarks"
import { browserClock, eventInterval } from "./dateHelpers"
import {
  dateStillShown,
  isStillThere,
  type TimetableEvents,
} from "./eventDates"
import { seenDateOf } from "./personalEvents"

type Selected = {
  /** The date as it was shown last. */
  event: WorkspaceEvent | null
  open: boolean
  /** Counts the openings: what the details hold goes away with its own. */
  session: number
  /** The date as an edit left it, or its undo, until the timetable has it. */
  next?: SeenDate | undefined
  /** It was missing at the last look: only the very same date can come back. */
  isAway: boolean
  /** The details closed by themselves, although something of their date still shows. */
  hasChanged: boolean
}

/**
 * How long a date can be missing before its details close. An edit writes several tables,
 * and the timetable hears of each on its own: a date can be hidden just before the event
 * that takes its place is there.
 */
const GONE_AFTER_MS = 500

/** What is selected, as it is now. Nothing once it is gone. */
const latestOf = (
  events: TimetableEvents,
  event: WorkspaceEvent,
  isAway: boolean,
) =>
  event.personalId === undefined
    ? events.once.find(({ key }) => key === event.key)
    : dateStillShown(events, seenDateOf(event.personalId, event), isAway)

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
    isAway: false,
    hasChanged: false,
  })

  const { selectedEvent, isGone, moved, isAway } = useMemo(() => {
    const { event, next, isAway: wasAway } = selected
    if (!event)
      return {
        selectedEvent: null,
        isGone: false,
        moved: undefined,
        isAway: false,
      }
    // The timetable of before the edit can still be there.
    const edited = next && dateStillShown(events, next, true)
    const latest = edited ?? latestOf(events, event, wasAway)
    const isMoved =
      latest?.personalId !== undefined &&
      (latest.key !== event.key ||
        latest.start !== event.start ||
        latest.repeat?.isOwn !== event.repeat?.isOwn)
    const isMissing = !latest && event.personalId !== undefined
    return {
      // The next change is about this event, on this day.
      moved: edited || isMoved ? latest : undefined,
      selectedEvent: latest ? { ...latest, hadTwin: event.hadTwin } : event,
      isGone: isMissing,
      isAway: isMissing,
    }
  }, [events, selected])

  if (moved)
    setSelected({ ...selected, event: moved, next: undefined, isAway: false })
  else if (isAway !== selected.isAway) setSelected({ ...selected, isAway })

  const closeEvent = useCallback(
    () => setSelected((current) => ({ ...current, open: false })),
    [],
  )
  // Removed in another tab: an undo there must not open the details again here.
  const isClosing = isGone && selected.open
  const latest = useRef({ events, event: selected.event })
  useEffect(() => {
    latest.current = { events, event: selected.event }
  })
  useEffect(() => {
    if (!isClosing) return
    const timer = setTimeout(() => {
      const { event, events: now } = latest.current
      const seen = event?.personalId && seenDateOf(event.personalId, event)
      const hasChanged = Boolean(seen && isStillThere(now, seen))
      setSelected((current) => ({ ...current, open: false, hasChanged }))
    }, GONE_AFTER_MS)
    return () => clearTimeout(timer)
  }, [isClosing])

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
      isAway: false,
      hasChanged: false,
    }))
  }, [])
  const follow = useCallback(
    (next: SeenDate | null) =>
      setSelected((current) => ({
        ...current,
        open: current.open && next !== null,
        next: next ?? undefined,
      })),
    [],
  )
  const goBack = useCallback(
    (from: SeenDate, to: SeenDate) =>
      setSelected((current) => {
        const { event, next } = current
        const id = event?.personalId
        const last = next ?? (id && event ? seenDateOf(id, event) : undefined)
        // Other details can be open since.
        return last && isSameSeen(last, from, browserClock)
          ? { ...current, next: to }
          : current
      }),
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
    /** The details closed by themselves, and the student can open that event again. */
    hasChanged: selected.hasChanged,
    /** After an edit of the open date: where it is now. Null closes its details. */
    follow,
    /** After the undo of that edit: the date takes its first name again. */
    goBack,
    openEvent,
    closeEvent,
    revealEvent,
  }
}

export type EventSelection = ReturnType<typeof useEventSelection>
