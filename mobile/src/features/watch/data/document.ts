// The document that the iPhone sends to the watch, version 1. What each field means and
// examples: watch/contract/README.md. Its reader: watch/core.

/** A reader that does not know the version keeps the document that it has. */
export const WATCH_DOCUMENT_VERSION = 1

/** ISO 8601 with "Z" or an offset: "2026-12-14T07:00:00.000Z". */
export type WatchInstant = string
/** A day without a zone: "2026-12-14". */
export type WatchDay = string

interface WatchEventBaseV1 {
  /** Unique in the document: two dates of a repeating event have two. */
  uid: string
  title: string | null
  location: string | null
  /** Validated `#RRGGBB`. */
  color: string
  isExam: boolean
  teachers: string[]
  tasksLeft: number
}

/** An event with hours, shorter than 24 hours. One with wrong hours is sent as it is. */
export interface WatchEventV1 extends WatchEventBaseV1 {
  startsAt: WatchInstant
  endsAt: WatchInstant
}

/** An event without hours, or one of 24 hours or more. */
export interface WatchAllDayEventV1 extends WatchEventBaseV1 {
  firstDay: WatchDay
  dayAfterLast: WatchDay
}

export interface WatchDocumentV1 {
  version: typeof WATCH_DOCUMENT_VERSION
  /** Milliseconds. The watch keeps a document only if this is higher than the one it has. */
  revision: number
  locale: "fr" | "en"
  /** IANA. The watch refuses a document with a zone that it does not know. */
  timeZone: string
  /** `empty`: the iPhone has no calendar, or erased its data. */
  state: "ready" | "empty"
  /** The first instant that is not covered: a midnight of `timeZone`. */
  through: WatchInstant
  /** The age shown on the watch. Null with personal events only. */
  refreshedAt: WatchInstant | null
  /** Sorted by start. */
  events: WatchEventV1[]
  allDay: WatchAllDayEventV1[]
}
