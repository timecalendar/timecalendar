import type {
  DeletableKind,
  Fields,
  FieldsByKind,
  Instant,
  KindName,
} from "./kinds"

// The messages of `POST /v1/sync`, as design.md describes them and as
// examples/sync.json shows them.

type ChangeHead<Kind extends string> = {
  /** A random UUID, made when the student edits. Applied once. */
  readonly id: string
  readonly kind: Kind
  readonly record: string
  /** The device's clock at the edit. Null for a repair, which only fills. */
  readonly at: Instant | null
  /** The account counter the device had reached, or its own accepted version. */
  readonly seen: number
  /**
   * The ids of the edits that this one replaces, the oldest first: those of its
   * field, or for a deletion those of the item, and of the tasks of an event.
   * An edit never names a creation that waits. Sent again for the calendar that
   * stays after a merge, it names the finished creation, which may have written
   * this field there. The server reads the last 500.
   */
  readonly replaces?: readonly string[]
}

/** One field, or several for the creation of an item. */
export type SetChange<K extends KindName = KindName> = {
  [Kind in K]: ChangeHead<Kind> & {
    readonly set: Partial<Readonly<FieldsByKind[Kind]>>
    readonly delete?: never
    /**
     * Creating a calendar, adding again one that the server no longer has, or
     * giving a new link to one that stopped: its token. A proof, never stored in
     * the record. Ignored when the account has a calendar here that still works,
     * or when the token finds none.
     */
    readonly link?: Kind extends "calendar" ? string : never
    readonly withEvent?: never
    readonly tasks?: never
  }
}[K]

export type DeleteChange<K extends DeletableKind = DeletableKind> = {
  [Kind in K]: ChangeHead<Kind> & {
    readonly delete: true
    /**
     * The student deleted its event, and not the task itself. `at` is then the time of
     * the move of the task to that event: a later move elsewhere keeps the task, and
     * the answer is `older`. The server ignores it on any other change.
     */
    readonly withEvent?: Kind extends "task" ? true : never
    /**
     * The ids of the tasks that the device showed on this event, also when there are
     * none. Any other task that the account has there counts as not seen: it is offered
     * back with the event. Without this list only `seen` decides. The server reads the
     * first 500, and ignores it on any other change. Never a reason to refuse.
     */
    readonly tasks?: Kind extends "personalEvent" ? readonly string[] : never
    readonly set?: never
    readonly link?: never
  }
}[K]

export type Change = SetChange | DeleteChange

/** A change from any version of the app, as a server receives it. */
export type AnyChange = ChangeHead<string> & {
  readonly set?: Fields
  readonly delete?: true
  readonly withEvent?: true
  readonly tasks?: readonly string[]
  readonly link?: string
}

export type SyncRequest<C = Change> = {
  /** The account of the data on this device, never the one of the session. */
  readonly account: string
  /** Null only at position 0, in a download from the start. */
  readonly epoch: string | null
  readonly position: number
  /** The device's clock when the request leaves. */
  readonly sentAt: Instant
  readonly format: number
  readonly changes: readonly C[]
}

/** What the server knows about a calendar. Never the address of the school. */
export type CalendarOnServer = {
  readonly id: string
  readonly token: string
  readonly name: string
  readonly schoolName: string | null
  readonly schoolId?: string | null
  readonly lastUpdatedAt: Instant
  readonly createdAt: Instant
}

export type LiveRecord<K extends KindName = KindName> = {
  [Kind in K]: {
    readonly kind: Kind
    readonly record: string
    readonly version: number
    readonly fields: Partial<Readonly<FieldsByKind[Kind]>>
    readonly deleted?: never
  } & (Kind extends "calendar"
    ? /** Null when the server no longer has it. */
      { readonly calendar: CalendarOnServer | null }
    : { readonly calendar?: never })
}[K]

export type DeletedRecord<K extends DeletableKind = DeletableKind> = {
  [Kind in K]: {
    readonly kind: Kind
    readonly record: string
    readonly version: number
    readonly deleted: true
    /**
     * The whole item as it was, when the deletion threw away a text that the
     * deleting device had not seen. An event and the tasks deleted with it all
     * carry it, or none does. Disappears after 30 days.
     */
    readonly discarded?: Partial<Readonly<FieldsByKind[Kind]>>
    /**
     * With `discarded`: by field, the version that its value was written with. A
     * field without one is not known, and an older server sends none.
     */
    readonly discardedVersions?: Readonly<
      Partial<Record<keyof FieldsByKind[Kind], number>>
    >
    /** This calendar was merged into the one with this id. */
    readonly mergedInto?: Kind extends "calendar" ? string : never
    readonly fields?: never
  }
}[K]

/** A record whose kind and fields this version knows. */
export type KnownRecord = LiveRecord | DeletedRecord

/** A record as it comes, perhaps from a newer version. */
export type AnyRecord = {
  readonly kind: string
  readonly record: string
  readonly version: number
  readonly fields?: Fields
  readonly deleted?: true
  readonly discarded?: Fields
  readonly discardedVersions?: Readonly<Record<string, number>>
  readonly mergedInto?: string
  readonly calendar?: CalendarOnServer | null
}

export const REFUSAL_REASONS = [
  "too_long",
  "invalid",
  "unknown_field",
  "unknown_kind",
  "not_deletable",
  "incomplete",
  "calendar_not_found",
  "too_many_calendars",
  "account_full",
  "record_too_large",
] as const

/** A device reads a reason it does not know as `invalid`. */
export type RefusalReason = (typeof REFUSAL_REASONS)[number]

export type Refusal = {
  /** Null when the whole item is concerned. */
  readonly field: string | null
  readonly reason: RefusalReason
}

export type ChangeResult = { readonly id: string } & (
  | {
      readonly status: "ok"
      readonly version: number
      /** The fields of the change where the value of the account stays. */
      readonly older?: readonly string[]
      /** The fields left out of an accepted creation. */
      readonly refused?: readonly Refusal[]
    }
  /**
   * Changed later elsewhere: `version` is the one of the value that stays. Also the
   * deletion of a task with `withEvent`, for its `owner`: nothing is deleted.
   */
  | {
      readonly status: "older"
      readonly version: number
      readonly refused?: readonly Refusal[]
    }
  /** Deleted: `version` is the one of the deletion. */
  | { readonly status: "gone"; readonly version: number }
  /**
   * This calendar is already in the account, under the id `into`. A change with
   * a link is finished. An edit was not applied: it is sent again for `into`,
   * with the id of the finished change in `replaces`.
   */
  | {
      readonly status: "merged"
      readonly into: string
      readonly older?: readonly string[]
      readonly refused?: readonly Refusal[]
    }
  | { readonly status: "refused"; readonly refused: readonly Refusal[] }
)

export type ChangeStatus = ChangeResult["status"]

/** One restore of the server. The oldest comes first in a list. */
export type Restore = {
  /** The epoch that ended. */
  readonly epoch: string
  /** The counter at that moment. */
  readonly position: number
}

/** One page: the answer to a request whose epoch and position are right. */
export type PageAnswer<R = AnyRecord> = {
  readonly epoch: string
  readonly restart: false
  /** Filled on the first page of a download from position 0. */
  readonly restores: readonly Restore[] | null
  /**
   * In the order of the changes. Empty on a page that is not the last: nothing
   * was applied. The last page may stop early, for lack of room. A change
   * without a result was not applied, and stays in the queue.
   */
  readonly results: readonly ChangeResult[]
  /**
   * The page above the position of the device. Also, whatever their version,
   * the records of every change that was repeated, `older`, `gone` or `merged`.
   */
  readonly records: readonly R[]
  /** Never behind a record of this answer. */
  readonly position: number
} &
  /** The position advanced, or there is at least one result. */
  (
    | { readonly more: true; readonly count: null }
    /** The live records of the account, to compare with those of the device. */
    | { readonly more: false; readonly count: number }
  )

/** Another epoch, or a position ahead of the counter. Nothing was applied. */
export type RestartAnswer = {
  readonly epoch: string
  readonly restart: true
  readonly restores: readonly Restore[]
  readonly results: readonly []
  readonly records: readonly []
  readonly position: 0
  readonly more: false
  readonly count: null
}

export type SyncAnswer<R = AnyRecord> = PageAnswer<R> | RestartAnswer
