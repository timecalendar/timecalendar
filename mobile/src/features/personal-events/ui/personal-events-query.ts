import type { PersonalEvent } from "@/features/personal-events/data"

export function matchesPersonalEventQuery(
  event: PersonalEvent,
  query: string,
): boolean {
  const needle = query.trim().toLocaleLowerCase()
  if (needle.length === 0) return true
  return [event.title, event.location, event.description].some(
    (field) => field?.toLocaleLowerCase().includes(needle) === true,
  )
}

/**
 * Upcoming: not yet ended, soonest first. Past: ended, most recent first.
 */
export function splitPersonalEvents(
  events: readonly PersonalEvent[],
  now: Date,
): { upcoming: PersonalEvent[]; past: PersonalEvent[] } {
  const nowMs = now.getTime()
  const upcoming = events
    .filter((event) => event.endsAt.getTime() >= nowMs)
    .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime())
  const past = events
    .filter((event) => event.endsAt.getTime() < nowMs)
    .sort((a, b) => b.startsAt.getTime() - a.startsAt.getTime())
  return { upcoming, past }
}
