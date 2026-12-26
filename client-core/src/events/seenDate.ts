import { datesOfName, dateOn } from "./dates"
import { DAY_MS } from "./days"
import {
  type DatedContent,
  type DatedEvent,
  familyOf,
  gives,
  nameOf,
  openContent,
  readDateOf,
  type ShownDate,
} from "./families"
import type { DateOf } from "./repeat"
import type { OpenDate } from "./seriesEdit"
import type { ZoneClock } from "./zones"

// Which date an open screen is on, while other devices write. Every screen and every write
// asks it here.

/** How an app reads the clock, and the days that the student sees. */
export type StudentClock = {
  clock: ZoneClock
  isSameDay: (a: Date, b: Date) => boolean
}

/**
 * What a screen keeps of the date that it showed last: the event, never the name. A name is
 * a label that a later edit can give to another date.
 */
export type SeenDate = {
  event: string
  /** It had no `repeat`. */
  isOnce: boolean
  /** When it started on the screen. */
  shownAt: Date
  /** Only for the words, and to show a text that was typed: it never says where to write. */
  name: DateOf | null
}

/** An event with all that two dates have to share to be the same one on a screen. */
export type SeenEvent = DatedEvent & {
  title: string
  color: string
  location?: string | null | undefined
  description?: string | null | undefined
  exam?: string | null | undefined
}

/** What a screen keeps of a date that it shows. */
export const seenOf = <E extends DatedEvent>({
  event,
  day,
  startsAt,
}: ShownDate<E>): SeenDate => ({
  event: event.id,
  isOnce: !event.repeat,
  shownAt: startsAt,
  name:
    day === null
      ? event.repeat
        ? null
        : readDateOf(event.partOf)
      : { event: familyOf(event), day },
})

/** The date to ask an edit about, once it was found. */
export const openOf = ({ event, day }: ShownDate<DatedEvent>): OpenDate => ({
  event: event.id,
  day,
})

const TEXTS = ["title", "color", "location", "description", "exam"] as const

/** Whether an event of its own shows just what its series would, as after its first task. */
const isCopy = <E extends SeenEvent>(held: ShownDate<E>, date: ShownDate<E>) =>
  held.startsAt.getTime() === date.startsAt.getTime() &&
  held.endsAt.getTime() === date.endsAt.getTime() &&
  TEXTS.every(
    (name) => (held.event[name] ?? null) === (date.event[name] ?? null),
  )

/**
 * The date of the screen, where it is now, or nothing. An event that shows once is found on
 * any day, as long as it did not repeat. In a series, it is what the same event gives on
 * the same day of the student, also at other hours, or the event of its own that took its
 * place without any change. A date that is gone by mistake costs one tap, and a text on
 * another date costs more.
 */
export function findShown<E extends SeenEvent>(
  content: DatedContent<E>,
  { event, isOnce, shownAt }: SeenDate,
  { clock, isSameDay }: StudentClock,
): ShownDate<E> | null {
  const { series, alone } = openContent(content, clock)
  const once = alone.find((date) => date.event.id === event)
  if (once) {
    // This version cannot read its rule, and shows its first date alone.
    const isUnread = Boolean(once.event.repeat)
    const isIt = isUnread ? isSameDay(once.startsAt, shownAt) : isOnce
    return isIt ? once : null
  }
  const own = series.find((one) => one.event.id === event)
  if (!own) return null
  const number = Math.floor(own.clock.shownAt(shownAt.getTime()) / DAY_MS)
  const day = nameOf(own.repeat, number)
  if (!gives(own, day)) return null
  const date = dateOn(own, number)
  if (!isSameDay(date.startsAt, shownAt)) return null
  if (!own.hidden.has(day)) return date
  const [held, ...others] = own.changed.filter((one) => one.day === day)
  return held && others.length === 0 && isCopy(held, date) ? held : null
}

/**
 * The same for a date that was missing, or that an edit of this device or its undo named:
 * only at the same moment, so that no other date comes in its place.
 */
export function findAgain<E extends SeenEvent>(
  content: DatedContent<E>,
  seen: SeenDate,
  student: StudentClock,
): ShownDate<E> | null {
  const date = findShown(content, seen, student)
  // The rows of before "Jamais" still give this day.
  if (!date || (seen.isOnce && date.event.repeat)) return null
  return date.startsAt.getTime() === seen.shownAt.getTime() ? date : null
}

/** Whether a write that asks nothing can go to this date: it is on the day on screen. */
export const isOnDay = (
  { startsAt }: ShownDate<DatedEvent>,
  { shownAt }: Pick<SeenDate, "shownAt">,
  { isSameDay }: Pick<StudentClock, "isSameDay">,
): boolean => isSameDay(startsAt, shownAt)

/** Whether both are the same date, for a screen that can have moved on since. */
export const isSameSeen = (
  a: SeenDate,
  b: SeenDate,
  { isSameDay }: Pick<StudentClock, "isSameDay">,
): boolean =>
  a.event === b.event &&
  ((a.isOnce && b.isOnce) || isSameDay(a.shownAt, b.shownAt))

/**
 * What a page can say of its date. "changed": something of it still shows, so adding what
 * was typed as a new event would make two of them. "gone": nothing is left of it.
 */
export type SeenState<E extends DatedEvent> =
  | { is: "found"; date: ShownDate<E> }
  | { is: "changed" }
  | { is: "gone" }

/** The name says here which words to use, and never which event to write to. */
export function stateOfSeen<E extends SeenEvent>(
  content: DatedContent<E>,
  seen: SeenDate,
  student: StudentClock,
): SeenState<E> {
  const date = findShown(content, seen, student)
  if (date) return { is: "found", date }
  const { event, isOnce, name } = seen
  const own = content.events.find(({ id }) => id === event)
  // After "Jamais" on the first date, a date of a series has no name any more.
  const isOnItsDay =
    own && !own.repeat && student.isSameDay(own.time.startsAt, seen.shownAt)
  const isThere =
    (isOnce && own !== undefined) ||
    isOnItsDay ||
    (name !== null &&
      datesOfName(openContent(content, student.clock), name).length > 0)
  return { is: isThere ? "changed" : "gone" }
}
