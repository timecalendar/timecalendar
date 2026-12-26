import type { Fields, Instant } from "./kinds"
import type { AnyRecord, CalendarOnServer, Refusal, Restore } from "./messages"
import type { ErrorCode } from "./routes"

// What the engine asks of a storage. The engine reads, decides alone, then hands
// over a list of finished operations. The storage writes them in one transaction
// of its own: nothing waits inside it, so SQLite (synchronous) and IndexedDB
// (closes when something else is awaited) both fit. See the README.

export type RecordRef = { readonly kind: string; readonly record: string }

/** An item of this device, with the fields and kinds it does not know. */
export type LocalRecord = RecordRef & {
  readonly fields: Fields
  /**
   * Kind `calendar` only. Null when the account said that the server has none, or this
   * device never had a link.
   */
  readonly calendar?: CalendarOnServer | null
}

/** One line of the queue. It names what changed and never holds the value. */
export type QueueRow = RecordRef & {
  /** The id of the change, a random UUID. */
  readonly id: string
  readonly action: "create" | "set" | "delete"
  /**
   * One name for `set`, every field of a new item for `create`. A `delete` has no field
   * to name. For an event, these are the ids of the tasks that the screen showed on it,
   * sent as `tasks`. For a task, `owner` when it goes only because its event does: it has
   * the time of its move to that event, and is sent with `withEvent`. A calendar added again is a
   * `create` too: the row that sends the link. An accepted `create` keeps only the
   * fields really written: those of `older` leave it, and each refused one becomes a
   * refused `set` row with a new id.
   */
  readonly fields: readonly string[]
  /** Null for a repair. */
  readonly at: Instant | null
  readonly seen: number
  /**
   * Every edit it replaces, directly or not, the oldest first. For an edit sent
   * again after a merge, also the finished creation of the merged calendar.
   */
  readonly replaces: readonly string[]
  /** The version it was accepted with. It stays until the position passes it. */
  readonly accepted: number | null
  /** Why it was refused, else empty. It stays until the student edits again. */
  readonly refused: readonly Refusal[]
}

/** What the device remembers of the account its data belongs to. */
export type SyncMemory = {
  /**
   * - `on`: signed in, or the session ended by itself. Edits are recorded.
   * - `kept`: signed out with "keep". Edits are recorded, deletions are not.
   * - `deleted`: the account was deleted. Nothing is recorded, and the next
   *   sign-in asks as on a device that never had an account.
   */
  readonly status: "on" | "kept" | "deleted"
  readonly account: string
  /**
   * `getPerson` of who joined it. When a restore erased the account, it is all
   * that says whose data this is. It never leaves the device from here.
   */
  readonly person: string
  /** The address of our server: another one never receives this queue. */
  readonly server: string
  readonly epoch: string
  /** Everything up to it was read. */
  readonly position: number
  /** The last list received. */
  readonly restores: readonly Restore[]
  /** The format of the app at the last full download. */
  readonly format: number
  readonly lastSyncAt: Instant | null
  /** What only the student can end, null while sync works. */
  readonly stopped: {
    readonly reason: "sessionEnded" | "updateRequired" | "notStarted"
    readonly since: Instant
  } | null
  readonly lastError: ErrorCode | "NO_ANSWER" | null
  /**
   * The difference that one comparison did not repair. It is not tried again
   * while both numbers are the same.
   */
  readonly countDifference: {
    readonly here: number
    readonly inAccount: number
  } | null
}

/** A full download, held beside the data until its last page is there. */
export type Download = {
  readonly account: string
  readonly epoch: string
  readonly position: number
  readonly restores: readonly Restore[]
  /** Null until the last page. */
  readonly count: number | null
}

/**
 * A text thrown away by a deletion, offered back for 30 days. When an event is
 * deleted, the offer is the event with all its tasks, never one of them alone.
 */
export type OfferedText = RecordRef & {
  /** The item, whole, to create again under a new id. */
  readonly fields: Fields
  /** The tasks deleted with an event. One of a later page is added. */
  readonly tasks: readonly LocalRecord[]
  /** This device deleted it: the sentence is the long one. */
  readonly deletedHere: boolean
  readonly offeredAt: Instant
  /** The line was closed. The entry stays on the account screen. */
  readonly closed: boolean
  /**
   * The student brought the whole text back, and the account has not answered yet.
   * The line is `closed` too, and is in no list and no count: its item is what
   * waits, and counts once.
   */
  readonly restored: boolean
}

/** The data of before joining, set aside on this device for 30 days. */
export type SetAside = { readonly savedAt: Instant }

/** Everything read at one moment, in one transaction. */
export type Snapshot = {
  /**
   * Changes with every write to what this type holds: by the student in any
   * tab, by the engine, by an import. Compared for equality only.
   */
  readonly revision: string | number
  /** Null when this device never had an account, or removed everything. */
  readonly memory: SyncMemory | null
  /** Whole, the oldest edit first. */
  readonly queue: readonly QueueRow[]
  /** Those asked for, without the ones that do not exist. */
  readonly records: readonly LocalRecord[]
  readonly download: Download | null
  readonly offers: readonly OfferedText[]
  readonly setAside: SetAside | null
}

export type StoredPart =
  | "records"
  | "queue"
  | "memory"
  | "download"
  | "offers"
  | "setAside"

export type SyncOperation =
  /** Creates the record, or replaces the fields named and keeps the others. */
  | ({ readonly do: "put" } & LocalRecord)
  | ({ readonly do: "remove" } & RecordRef)
  /**
   * A calendar was merged: what the app keeps under the old id (classes,
   * alerts) goes to the new one, and the old record disappears. The record of
   * the new id stays as it is, or is made from the old one when absent. The
   * rows of the queue are moved by operations of their own.
   */
  | {
      readonly do: "moveCalendar"
      readonly from: string
      readonly to: string
    }
  /** Adds a row at the end, or replaces the one with this id in its place. */
  | { readonly do: "queue"; readonly row: QueueRow }
  | { readonly do: "unqueue"; readonly ids: readonly string[] }
  | { readonly do: "remember"; readonly memory: SyncMemory }
  /** Adds a page to the download. A new one begins after `erase`. */
  | {
      readonly do: "hold"
      readonly download: Download
      readonly records: readonly AnyRecord[]
    }
  /** Adds or replaces the text offered back for this item. */
  | { readonly do: "offer"; readonly offer: OfferedText }
  | { readonly do: "dropOffer"; readonly offer: RecordRef }
  /** Copies the records aside, in place of an older copy. */
  | { readonly do: "setAside"; readonly savedAt: Instant }
  /**
   * The copy takes the place of the records. The queue, the memory, the
   * download, the offers and the copy itself are erased.
   */
  | { readonly do: "putBack" }
  | { readonly do: "erase"; readonly parts: readonly StoredPart[] }

/**
 * Calls take effect in the order they were made: a `read` or an `apply` called
 * after an `apply` sees its result, also when that one was not awaited.
 */
export type SyncStorage = {
  /** What a closed page or app leaves behind: all of it, or nothing. */
  readonly keeps: "device" | "nothing" | "blocked"
  /** The state, the whole queue, and the records asked for. */
  read: (records: "all" | readonly RecordRef[]) => Promise<Snapshot>
  /** The records of the download, one per id, in no order. */
  readDownload: () => Promise<readonly AnyRecord[]>
  /**
   * Writes every operation in order, in one transaction. When `revision` is no
   * longer the present one it writes nothing and answers `stale`: the engine
   * reads and decides again. When anything fails, or an operation is unknown,
   * it writes nothing and the promise is rejected.
   */
  apply: (
    operations: readonly SyncOperation[],
    revision: Snapshot["revision"],
  ) => Promise<"applied" | "stale">
}

/**
 * An edit of the student, reduced to the fields that really change. Deleting an
 * event is one edit: the write function deletes its tasks with it.
 */
export type Edit =
  | ({ readonly do: "create" } & LocalRecord & Repairable)
  | ({ readonly do: "change" } & RecordRef & {
        readonly fields: Fields
      } & Repairable)
  | ({ readonly do: "delete" } & RecordRef)

/**
 * `isRepair`: the device writes it by itself, and nobody typed it. It has no time, so
 * it only fills, or replaces what this device had seen. What the student types in the
 * same item is an edit of its own, after it. A deleted id never comes back: the device
 * gives another one to what it makes in the place of a deleted item.
 */
type Repairable = { readonly isRepair?: true | undefined }

/**
 * What an edit adds beside itself, written by the write function of each app in
 * the transaction that saves the edit, before the edit. Synchronous, for the
 * same reason. No rows for a device without an account. When an event is
 * deleted, the open offers of its tasks become one offer, of the event with all
 * its tasks. Filled by the engine (T19).
 */
export type QueueEdit = (
  edit: Edit,
  context: {
    readonly memory: SyncMemory | null
    /**
     * The rows of this record, the oldest first. When an event is deleted, those
     * of its tasks too: the deletion replaces them all.
     */
    readonly rows: readonly QueueRow[]
    /**
     * This record as it is before the edit, if it exists. When an event is
     * deleted, its tasks too.
     */
    readonly records: readonly LocalRecord[]
    /**
     * The offers of this record that are not `closed`. When an event is deleted,
     * those of its tasks too: such a task has no record any more, so it is found
     * by the `owner` in the `fields` of its offer.
     */
    readonly offers: readonly OfferedText[]
    readonly now: Instant
    readonly newId: () => string
  },
) => readonly Extract<
  SyncOperation,
  { do: "queue" | "unqueue" | "offer" | "dropOffer" }
>[]

/** What the account does not have yet, counted in items. */
export type NotInAccount = {
  readonly waiting: readonly RecordRef[]
  readonly refused: readonly RecordRef[]
  /** Items in one list or in both: the number the screens show. */
  readonly count: number
}

/**
 * An item with several edits counts once. An accepted row is in the account,
 * even while it waits for the position to pass it.
 */
export function getNotInAccount(queue: readonly QueueRow[]): NotInAccount {
  const waiting = new Map<string, RecordRef>()
  const refused = new Map<string, RecordRef>()
  for (const { kind, record, accepted, refused: reasons } of queue) {
    const key = JSON.stringify([kind, record])
    if (reasons.length > 0) refused.set(key, { kind, record })
    else if (accepted === null) waiting.set(key, { kind, record })
  }
  return {
    waiting: [...waiting.values()],
    refused: [...refused.values()],
    count: new Set([...waiting.keys(), ...refused.keys()]).size,
  }
}
