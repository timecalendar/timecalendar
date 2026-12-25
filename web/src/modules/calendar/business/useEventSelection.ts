import { useCallback, useMemo, useState } from "react"
import { useWorkspaceStore } from "../store/calendarStore"
import type { WorkspaceEvent } from "../types"
import { hasTwin } from "./classMarks"
import { eventInterval } from "./dateHelpers"
import { datesInRange, eventAtDate, type TimetableEvents } from "./eventDates"

/** What is selected, as it is now. An event of the student is known by its id and its day. */
function latestOf(events: TimetableEvents, selected: WorkspaceEvent) {
  const { key, personalId: id, day } = selected
  if (id === undefined) return events.once.find((event) => event.key === key)
  const latest = eventAtDate(events, { id, day })
  if (day !== undefined || latest?.day === undefined) return latest
  // It became a series elsewhere: the details stay on the date that was opened.
  const there = datesInRange(events, eventInterval(selected))
  return there.find(({ personalId }) => personalId === id) ?? latest
}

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
  const [selected, setSelected] = useState<{
    event: WorkspaceEvent | null
    open: boolean
  }>({ event: null, open: false })

  const { selectedEvent, isGone } = useMemo(() => {
    const { event } = selected
    if (!event) return { selectedEvent: null, isGone: false }
    const latest = latestOf(events, event)
    return {
      selectedEvent: latest ? { ...latest, hadTwin: event.hadTwin } : event,
      isGone: !latest && event.personalId !== undefined,
    }
  }, [events, selected])

  // Removed in another tab: an undo there must not open the details again here.
  if (isGone && selected.open) setSelected({ ...selected, open: false })

  const openEvent = useCallback((event: WorkspaceEvent) => {
    const { calendars, eventCache } = useWorkspaceStore.getState()
    const opened =
      event.personalId === undefined
        ? { ...event, hadTwin: hasTwin(event, calendars, eventCache) }
        : event
    setSelected({ event: opened, open: true })
  }, [])
  const closeEvent = useCallback(
    () => setSelected((current) => ({ ...current, open: false })),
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
    openEvent,
    closeEvent,
    revealEvent,
  }
}

export type EventSelection = ReturnType<typeof useEventSelection>
