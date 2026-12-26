import {
  type EventFormValues,
  eventFieldsOf,
  eventFormValuesOf,
  newEventFormValues,
  type RepeatForm,
  roundUpToHalfHour,
} from "@timecalendar/client-core/events"
import { formatInTimeZone } from "date-fns-tz"

import {
  newId,
  type NewPersonalEvent,
  type PersonalEvent,
} from "@/features/personal-events/data"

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

/**
 * The new event of a valid form, with the rule that the form shows: its first date can be
 * later than the day that was typed. An edit only saves `changedEventFields`.
 */
export function buildEventFromForm(
  values: EventFormValues,
  created: RepeatForm["created"] = null,
): NewPersonalEvent {
  const { location, description, time, repeat, ...fields } = {
    ...eventFieldsOf(values),
    repeat: undefined,
    ...created,
  }
  return {
    uid: newId(),
    ...fields,
    ...time,
    ...(repeat && { repeat }),
    exportedAt: new Date(),
    location: location ?? undefined,
    description: description ?? undefined,
  }
}
