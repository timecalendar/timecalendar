import type { CalendarEvent } from "@/features/calendar/data"

/** The events the Agenda shows and the civil-day window they were read for. */
export type AgendaRead = {
  events: readonly CalendarEvent[]
  window: { fromDay: string; toDay: string }
}

/**
 * The read the Agenda shows: the live read once it has settled, else the days
 * held on screen when the window last grew, while they still fit the window. A
 * grown window's read starts empty until it settles; showing it would collapse
 * the list, and the days would come back scrolled to the first loaded day
 * instead of where the user was.
 */
export function shownAgendaRead(
  live: AgendaRead,
  ready: boolean,
  held: AgendaRead | null,
): AgendaRead {
  if (ready || held === null) return live
  const fits =
    held.window.fromDay >= live.window.fromDay &&
    held.window.toDay <= live.window.toDay
  return fits ? held : live
}
