import { datesOfName, dateOn, isFamilyOnDay } from "./dates"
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

/**
 * The date of the screen, where it is now, or nothing. An event that shows once is found on
 * any day, as long as it did not repeat. In a series, it is what the same event gives on
 * the same day of the student, also at other hours. A date that became an event of its own
 * is not that one: only an edit of this device says so, by `shownAfter`. A date that is gone
 * by mistake costs one tap, and a text on another date costs more.
 */
export function findShown<E extends DatedEvent>(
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
  return own.hidden.has(day) ? null : date
}

/**
 * The same for a date that was missing, or that an edit of this device or its undo named:
 * only at the same moment, so that no other date comes in its place.
 */
export function findAgain<E extends DatedEvent>(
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

/** Where an edit of this device, or its undo, put a date. */
export type DateMove = { from: SeenDate; to: SeenDate | null }

/**
 * Whether what is on this date goes with it. The exact moment: a student can have two dates
 * of one series on the same day, and other details or another text can be open since.
 */
export const isMovedBy = (
  { event, shownAt }: SeenDate,
  { from }: DateMove,
): boolean =>
  event === from.event && shownAt.getTime() === from.shownAt.getTime()

/**
 * What a page can say of its date. "changed": something of it still shows, so adding what
 * was typed as a new event would make two of them. "gone": nothing is left of it.
 */
export type SeenState<E extends DatedEvent> =
  | { is: "found"; date: ShownDate<E> }
  | { is: "changed" }
  | { is: "gone" }

/** The name says here which words to use, and never which event to write to. */
export function stateOfSeen<E extends DatedEvent>(
  content: DatedContent<E>,
  seen: SeenDate,
  student: StudentClock,
): SeenState<E> {
  const date = findShown(content, seen, student)
  if (date) return { is: "found", date }
  const { event, isOnce, shownAt, name } = seen
  const own = content.events.find(({ id }) => id === event)
  // After "Jamais" on the first date, a date of a series has no name any more.
  const isOnItsDay =
    own && !own.repeat && student.isSameDay(own.time.startsAt, shownAt)
  const opened = openContent(content, student.clock)
  const isThere =
    (isOnce && own !== undefined) ||
    isOnItsDay ||
    // Its event names a family since: it repeats, or two parts of one day are apart. This
    // date can be another event of that family: a part, a changed date, an undo.
    isFamilyOnDay(opened, event, shownAt, student.isSameDay) ||
    // On another day, only its name says it. Its event keeps the days of the names it had.
    (name !== null &&
      [name.event, event].some(
        (family) => datesOfName(opened, { ...name, event: family }).length > 0,
      ))
  return { is: isThere ? "changed" : "gone" }
}

/**
 * Whether the series of a date is there, with or without that date: the one that it names,
 * or the one that its own event started since, when another device made it repeat. After
 * "Jamais", an event still names the series before.
 */
export const hasSeriesOf = (
  { events }: Pick<DatedContent<DatedEvent>, "events">,
  { event: id, name }: SeenDate,
): boolean =>
  events.some((event) => {
    const family = familyOf(event)
    return Boolean(event.repeat) && (family === id || family === name?.event)
  })
