import { isSameDay } from "date-fns"
import { useCallback, useMemo, useState } from "react"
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

  const { selectedEvent, isGone, moved } = useMemo(() => {
    const { event } = selected
    if (!event) return { selectedEvent: null, isGone: false, moved: undefined }
    const latest = latestOf(events, event)
    const isMoved =
      latest?.personalId !== undefined &&
      latest.personalId === event.personalId &&
      (latest.day !== event.day || latest.start !== event.start)
    return {
      // The next change is about this day, and this name of its date.
      moved: isMoved ? latest : undefined,
      selectedEvent: latest ? { ...latest, hadTwin: event.hadTwin } : event,
      isGone: !latest && event.personalId !== undefined,
    }
  }, [events, selected])

  if (moved) setSelected({ ...selected, event: moved })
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
