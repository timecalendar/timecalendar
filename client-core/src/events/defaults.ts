import { DEFAULT_EVENT_COLOR } from "./colors"
import type { DatedEvent, ShownDate } from "./families"
import type { EventFields, EventFormValues } from "./form"

/** What an event has on the screen. A place or a note that nobody ever set is absent. */
type ShownFields = Pick<EventFields, "title" | "color" | "time"> & {
  [Name in "location" | "description"]?: EventFields[Name] | undefined
}

const MINUTE_MS = 60 * 1000
const STEP_MS = 30 * MINUTE_MS

export const DEFAULT_EVENT_DURATION_MS = 60 * MINUTE_MS

/** The hour a new event starts at on a day that is not today. */
export const DEFAULT_EVENT_START_HOUR = 9

/**
 * The next half hour on the student's clock: 14:37 gives 15:00, and 14:30 stays.
 * `offsetMinutes` is what that clock adds to UTC at `now`: 60 in Paris in winter.
 */
export function roundUpToHalfHour(now: Date, offsetMinutes: number): Date {
  const wallMs = now.getTime() + offsetMinutes * MINUTE_MS
  const past = ((wallMs % STEP_MS) + STEP_MS) % STEP_MS
  return past === 0 ? now : new Date(now.getTime() + STEP_MS - past)
}

/** The form of a new event that starts at `startsAt`. */
export const newEventFormValues = (startsAt: Date): EventFormValues => ({
  title: "",
  startsAt,
  endsAt: new Date(startsAt.getTime() + DEFAULT_EVENT_DURATION_MS),
  color: DEFAULT_EVENT_COLOR,
  location: "",
  description: "",
})

/**
 * The form of an event that exists and never repeats. One that can repeat is refused: its
 * `time` is the one of its first date. See `dateFormValuesOf`.
 */
export const eventFormValuesOf = ({
  time,
  location,
  description,
  ...fields
}: ShownFields & { repeat?: never }): EventFormValues => ({
  ...fields,
  ...time,
  location: location ?? "",
  description: description ?? "",
})

/** The form of a date on screen, as `datesBetween` gives it, whether it repeats or not. */
export const dateFormValuesOf = ({
  event: { title, color, location, description },
  startsAt,
  endsAt,
}: ShownDate<DatedEvent & ShownFields>): EventFormValues =>
  eventFormValuesOf({
    title,
    color,
    time: { startsAt, endsAt },
    location,
    description,
  })

/**
 * Moving the start moves the end with it, so the event keeps its duration. An
 * end that was not after the start has no duration to keep, and stays.
 */
export function withStart<T extends EventFields["time"]>(
  values: T,
  startsAt: Date,
): T {
  const duration = values.endsAt.getTime() - values.startsAt.getTime()
  const endsAt =
    duration > 0 ? new Date(startsAt.getTime() + duration) : values.endsAt
  return { ...values, startsAt, endsAt }
}
