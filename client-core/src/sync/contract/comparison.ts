import type { Instant, Json, KindName } from "./kinds"
import type { AnyRecord } from "./messages"
import type { AccountAnswer, CalendarMatch } from "./routes"
import type { Download, SetAside, Snapshot, SyncOperation } from "./storage"

// Comparing the data of a device with a full download (T42), and what the sheet
// that joins an account needs to show.

/** What one side holds: "L3 Info · 4 personal events, 7 tasks". */
export type Contents = {
  /** The names of the calendars, in the order of the app. */
  readonly calendars: readonly string[]
  readonly personalEvents: number
  readonly tasks: number
  /** Subjects with a name, colour, emoji, note or mark of the student. */
  readonly subjects: number
  readonly classMarks: number
}

export type JoiningSheet = {
  /**
   * `notStarted` and `empty` say that the account is empty. With an empty
   * device as well, the sheet has no "add" question.
   */
  readonly account: "notStarted" | "empty" | "full"
  /** "This data comes from another account." */
  readonly isFromOtherAccount: boolean
  readonly onDevice: Contents
  readonly inAccount: Contents
  /** The part of `onDevice` that the account lacks: what [Add] adds. */
  readonly added: Contents
  /**
   * The copy that [Do not add] would replace: "It replaces your data from before
   * 12 March". Null when there is none, or when the device holds nothing.
   */
  readonly replaces: SetAside | null
  /**
   * Typed here, with another value in the account, and in no copy after [Add]:
   * an older copy is already there, and a second one is never made. Empty when a
   * copy will hold them.
   */
  readonly notKept: readonly FieldDifference[]
}

/** Both sides had a value. The one of the account was kept. */
export type FieldDifference = {
  readonly kind: KindName
  readonly record: string
  /**
   * What the student calls the item: a subject, an event, a calendar. For a date, the
   * part of the series that covers it. Null when that part is gone, cannot be told, or has
   * another title or day on each side:
   * each app has its own words for it.
   */
  readonly name: string | null
  readonly field: string
  readonly onDevice: Json
  readonly inAccount: Json
  /** Of the mark of a date: what to say in place of both values. */
  readonly date?: DateDifference
}

/** What a side did of a date of a series. */
export type DateState = "shown" | "removed" | "changed"

/**
 * What each side did of a date, before the joining. Both can be "changed": each side has an
 * event of its own for this date, and nobody can say which one to look for.
 */
export type DateDifference = {
  /**
   * When its series gives it. Null when no series here gives it any more, and when the
   * title or the day of this date is not the same on the two sides.
   */
  readonly startsAt: string | null
  /**
   * What happened to the date: each value is yes, or no for "shown". Null when one side
   * removed it and the other changed it: each value then says its own state.
   */
  readonly question: "removed" | "changed" | null
  readonly onDevice: DateState
  readonly inAccount: DateState
}

export type ComparisonInput = {
  /** Read with every record. */
  readonly device: Snapshot
  /** Null when the account does not exist yet. */
  readonly download: Download | null
  readonly downloaded: readonly AnyRecord[]
  readonly account: AccountAnswer["status"]
  /** `getPerson` of who is signed in. */
  readonly person: string
  /** The calendars of this device that the account already has. */
  readonly calendarMatches: readonly CalendarMatch[]
  readonly now: Instant
  readonly newId: () => string
}

/**
 * The same comparison serves the first sign-in, an update, a restore and a count
 * that differs. The operations are about `records`, `queue` and `setAside`: the
 * engine adds the end of the download and what the device remembers.
 */
export type Comparison = {
  /** Null when there is nothing to ask: `add` is applied at once. */
  readonly sheet: JoiningSheet | null
  readonly differences: readonly FieldDifference[]
  /**
   * One set of data, and rows for what the account lacks. A copy that is already
   * set aside stays as it is.
   */
  readonly add: readonly SyncOperation[]
  /**
   * The device's data set aside, in place of an older copy, and the account's in
   * its place.
   */
  readonly doNotAdd: readonly SyncOperation[]
}

/** Filled by T42. Applying its result, then comparing again, changes nothing. */
export type Compare = (input: ComparisonInput) => Comparison
