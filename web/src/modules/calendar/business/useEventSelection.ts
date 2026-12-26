import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { type DateMove, type SeenDate } from "@timecalendar/client-core/events"
import { askForNews } from "../store/accountNews"
import { useWorkspaceStore } from "../store/calendarStore"
import type { WorkspaceEvent } from "../types"
import { hasTwin } from "./classMarks"
import { eventInterval } from "./dateHelpers"
import {
  dateStillShown,
  isStillThere,
  type TimetableEvents,
} from "./eventDates"
import { movedBy, seenDateOf } from "./personalEvents"

type Selected = {
  /** The date as it was shown last. */
  event: WorkspaceEvent | null
  open: boolean
  /** Counts the openings: what the details hold goes away with its own. */
  session: number
  /** Where an edit of this page put the date, or its undo, until the timetable has it. */
  next?: SeenDate | undefined
  /** How many of the `moves` of the store it heard. */
  heard: number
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
export const GONE_AFTER_MS = 500

const placeOf = ({ event, next }: Pick<Selected, "event" | "next">) =>
  next ?? (event?.personalId ? seenDateOf(event.personalId, event) : undefined)

/** The details, with what the edits of this page said since. */
function afterMoves(selected: Selected, moves: readonly DateMove[]): Selected {
  if (selected.heard === moves.length) return selected
  const now = { ...selected, heard: moves.length }
  const place = placeOf(selected)
  if (!place) return now
  const next = movedBy(place, moves.slice(selected.heard))
  if (next === place) return now
  return next ? { ...now, next } : { ...now, open: false }
}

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
 * override) while it is open. An edit of this page says where its date is now, and
 * another place never does: it then closes when its event is removed, or when its day
 * shows no more.
 */
export function useEventSelection(
  events: TimetableEvents,
  goTo: (date: Date) => void,
) {
  const moves = useWorkspaceStore((state) => state.moves)
  const [kept, setSelected] = useState<Selected>({
    event: null,
    open: false,
    session: 0,
    heard: 0,
    isAway: false,
    hasChanged: false,
  })

  const selected = useMemo(() => afterMoves(kept, moves), [kept, moves])
  const { selectedEvent, isGone, moved, isAway } = useMemo(() => {
    const { event, next, isAway: wasAway } = selected
    if (!event)
      return {
        selectedEvent: null,
        isGone: false,
        moved: undefined,
        isAway: false,
      }
    // After an edit of this page, the date is only there: the timetable of before can still
    // have it at its first place, and another date can be there since.
    const latest = next
      ? dateStillShown(events, next, true)
      : latestOf(events, event, wasAway)
    const isMoved =
      latest?.personalId !== undefined &&
      (latest.key !== event.key ||
        latest.start !== event.start ||
        latest.repeat?.isOwn !== event.repeat?.isOwn)
    const isMissing = !latest && event.personalId !== undefined
    return {
      // The next change is about this event, on this day.
      moved: (latest && next) || isMoved ? latest : undefined,
      selectedEvent: latest ? { ...latest, hadTwin: event.hadTwin } : event,
      isGone: isMissing,
      isAway: isMissing,
    }
  }, [events, selected])

  if (moved)
    setSelected({ ...selected, event: moved, next: undefined, isAway: false })
  else if (isAway !== selected.isAway || selected !== kept)
    setSelected({ ...selected, isAway })

  const closeEvent = useCallback(
    () => setSelected((current) => ({ ...current, open: false })),
    [],
  )
  // Removed in another tab: an undo there must not open the details again here.
  const isClosing = isGone && selected.open
  const latest = useRef({ events, place: placeOf(selected) })
  useEffect(() => {
    latest.current = { events, place: placeOf(selected) }
  })
  const { open, session } = selected
  const goneSince = useRef<{ session: number; time: number }>(null)
  useEffect(() => {
    const close = () => {
      const { events: now, place } = latest.current
      const hasChanged = Boolean(place && isStillThere(now, place))
      setSelected((current) => ({ ...current, open: false, hasChanged }))
    }
    const since = goneSince.current
    if (!isClosing) {
      goneSince.current = null
      // Back too late: the timer of a tab in the background stops, or runs late.
      const isLate =
        since?.session === session && Date.now() - since.time >= GONE_AFTER_MS
      if (open && isLate) close()
      return
    }
    goneSince.current = { session, time: Date.now() }
    const timer = setTimeout(close, GONE_AFTER_MS)
    return () => clearTimeout(timer)
  }, [isClosing, open, session])

  const openEvent = useCallback((event: WorkspaceEvent) => {
    const { calendars, eventCache, moves: past } = useWorkspaceStore.getState()
    const opened =
      event.personalId === undefined
        ? { ...event, hadTwin: hasTwin(event, calendars, eventCache) }
        : event
    setSelected(({ session }) => ({
      event: opened,
      open: true,
      session: session + 1,
      heard: past.length,
      isAway: false,
      hasChanged: false,
    }))
    if (event.personalId !== undefined) askForNews()
  }, [])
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
    openEvent,
    closeEvent,
    revealEvent,
  }
}

export type EventSelection = ReturnType<typeof useEventSelection>
