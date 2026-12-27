import { withoutPast } from "./build-document"
import type { WatchDocumentV1 } from "./document"

const HOUR_MS = 60 * 60 * 1000
/** What the face shows after it can wait for the next opening of the watch app. */
const FACE_AHEAD_MS = 48 * HOUR_MS
/** The watch says that its data is old after this time without news from the school. */
const OLD_AFTER_MS = 72 * HOUR_MS

const isSameAge = (one: string | null, other: string | null): boolean =>
  one === null || other === null
    ? one === other
    : Math.abs(Date.parse(one) - Date.parse(other)) < HOUR_MS

/**
 * Whether the watch would show the same with both. An event that ended since the last one
 * changes nothing: the watch knows the time. Neither does an age that moved by less than an
 * hour.
 */
export function isSameTimetable(
  sent: WatchDocumentV1,
  next: WatchDocumentV1,
  now: Date,
): boolean {
  const content = (document: WatchDocumentV1) => {
    const { events, allDay, locale, timeZone, state, through } = withoutPast(
      document,
      now,
    )
    // In an empty one, it is the instant of the sending.
    const end = state === "empty" ? null : Date.parse(through)
    return JSON.stringify([events, allDay, locale, timeZone, state, end])
  }
  return (
    isSameAge(sent.refreshedAt, next.refreshedAt) &&
    content(sent) === content(next)
  )
}

/**
 * What the watch face shows in the coming 48 hours: two documents with the same key draw
 * the same face until then. It shows the next event, however far.
 */
export function faceKey(document: WatchDocumentV1, now: Date): string {
  const { events, allDay, refreshedAt, ...rest } = withoutPast(document, now)
  const end = now.getTime() + FACE_AHEAD_MS
  const isWrong = (startsAt: string, endsAt: string) =>
    Date.parse(endsAt) < Date.parse(startsAt)
  const certain = events.filter(
    ({ startsAt, endsAt }) => !isWrong(startsAt, endsAt),
  )
  const later = certain.find(({ startsAt }) => Date.parse(startsAt) >= end)
  const lastStart = later ? Date.parse(later.startsAt) : end
  const shown = certain.filter(
    ({ startsAt }) => Date.parse(startsAt) <= lastStart,
  )
  const oldAt =
    refreshedAt === null ? null : Date.parse(refreshedAt) + OLD_AFTER_MS
  return JSON.stringify([
    shown.map(({ title, location, startsAt, endsAt, color, isExam }) => [
      title,
      location,
      startsAt,
      endsAt,
      color,
      isExam,
    ]),
    // The sign of hours to check, on these days.
    events
      .filter(({ startsAt, endsAt }) => isWrong(startsAt, endsAt))
      .map(({ startsAt, endsAt }) => [startsAt, endsAt]),
    allDay
      .filter(({ firstDay, dayAfterLast }) => dayAfterLast <= firstDay)
      .map(({ firstDay, dayAfterLast }) => [firstDay, dayAfterLast]),
    oldAt !== null && oldAt < end ? oldAt : null,
    // "No class" names the last day that is covered.
    shown.length === 0 && rest.state === "ready" ? rest.through : null,
    rest.state,
    rest.locale,
    rest.timeZone,
  ])
}
