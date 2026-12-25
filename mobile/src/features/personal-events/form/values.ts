import {
  type EventFormValues,
  eventFieldsOf,
  eventFormValuesOf,
  newEventFormValues,
  roundUpToHalfHour,
} from "@timecalendar/client-core/events"
import { formatInTimeZone } from "date-fns-tz"

import { newId, type PersonalEvent } from "@/features/personal-events/data"

// The rules of the form are those of `client-core`. Here is what only the phone knows:
// the zone of the student, and the shape of its events.

// The calendar data barrel has a helper for it, but it already depends on personal-events:
// importing it here would be a cycle.
function zoneOffsetMinutes(instant: Date, zone: string): number {
  const offset = formatInTimeZone(instant, zone, "xxx")
  const magnitude = Number(offset.slice(1, 3)) * 60 + Number(offset.slice(4, 6))
  return offset.startsWith("-") ? -magnitude : magnitude
}

/** The next half hour on the clock of `zone`. */
export const nextHalfHour = (now: Date, zone: string): Date =>
  roundUpToHalfHour(now, zoneOffsetMinutes(now, zone))

export const initialEventFormValues = (
  existing: PersonalEvent | undefined,
  { now, zone }: { now: Date; zone: string },
): EventFormValues =>
  existing
    ? eventFormValuesOf({
        title: existing.title,
        color: existing.color,
        time: { startsAt: existing.startsAt, endsAt: existing.endsAt },
        location: existing.location ?? null,
        description: existing.description ?? null,
      })
    : newEventFormValues(nextHalfHour(now, zone))

/** The new event of a valid form. An edit only saves `changedEventFields`. */
export function buildEventFromForm(values: EventFormValues): PersonalEvent {
  const { time, location, description, ...fields } = eventFieldsOf(values)
  return {
    uid: newId(),
    ...fields,
    ...time,
    exportedAt: new Date(),
    location: location ?? undefined,
    description: description ?? undefined,
  }
}
