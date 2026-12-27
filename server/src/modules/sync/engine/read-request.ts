import { AccountException } from "modules/account/errors/account.exception"
import { isUsableId, readInstant } from "modules/sync/kinds/clean-text"
import { SYNC_LIMITS } from "modules/sync/kinds/sync-limits"

/** A change whose form is right. Its fields are still to be checked. */
export interface SyncChange {
  id: string
  isReadable: true
  kind: string
  record: string
  /** Milliseconds since 1970 on the clock of the device. Null for a repair. */
  at: number | null
  seen: number
  /** The last 500, the oldest first. */
  replaces: string[]
  isDeletion: boolean
  /** The deletion of a task whose event the student deleted, and not the task itself. */
  isWithEvent: boolean
  /** The tasks that the device showed on the event it deletes. Null without a list. */
  shownTasks: ReadonlySet<unknown> | null
  /** Null for a deletion. */
  set: Record<string, unknown> | null
  link: string | null
}

/** A change whose form is wrong. It is refused alone, under its id. */
export interface UnreadableChange {
  id: string
  isReadable: false
  /** Null when it is not even a text. */
  kind: string | null
}

export interface ReadRequest {
  account: string
  epoch: string | null
  position: number
  /** Milliseconds since 1970 on the clock of the device. */
  sentAt: number
  changes: (SyncChange | UnreadableChange)[]
}

type Values = Record<string, unknown>

const isObject = (value: unknown): value is Values =>
  typeof value === "object" && value !== null && !Array.isArray(value)

const isCounter = (value: unknown): value is number =>
  Number.isSafeInteger(value) && (value as number) >= 0

/** Of a kind or a field: written by a developer, never a text of a student. */
const isName = (name: string) => /^\w{1,64}$/u.test(name)

const isSet = (value: unknown): value is Values =>
  isObject(value) &&
  Object.keys(value).length > 0 &&
  Object.keys(value).every(isName)

const readChange = (change: unknown): SyncChange | UnreadableChange | null => {
  if (!isObject(change) || !isUsableId(change.id)) return null
  const { id, kind, record, at, seen, set, link } = change
  const replaces = change.replaces ?? []
  const time = at === null ? null : readInstant(at)
  const isDeletion = change.delete === true
  const isReadable =
    typeof kind === "string" &&
    isName(kind) &&
    isUsableId(record) &&
    (at === null || time !== null) &&
    isCounter(seen) &&
    Array.isArray(replaces) &&
    replaces.every(isUsableId) &&
    (isDeletion ? set === undefined : isSet(set)) &&
    (isDeletion || change.delete === undefined) &&
    (link === undefined || typeof link === "string")
  if (!isReadable)
    return { id, isReadable, kind: typeof kind === "string" ? kind : null }
  return {
    id,
    isReadable,
    kind,
    record,
    at: time,
    seen,
    replaces: replaces.slice(-SYNC_LIMITS.replaces),
    isDeletion,
    // Never a reason to refuse the change.
    isWithEvent: change.withEvent === true,
    shownTasks:
      isDeletion && Array.isArray(change.tasks)
        ? new Set(change.tasks.slice(0, SYNC_LIMITS.shownTasks))
        : null,
    set: isDeletion ? null : (set as Values),
    link: link ?? null,
  }
}

/**
 * Reads the body of a sync by hand. What is wrong with one change concerns that
 * change only: another one, of the same student, must still go through. The
 * request is refused whole only when no result could be given.
 */
export const readRequest = (body: unknown): ReadRequest => {
  const invalid = () => new AccountException("INVALID_REQUEST")
  if (!isObject(body)) throw invalid()
  const { account, epoch, position, format, changes } = body
  const sentAt = readInstant(body.sentAt)
  if (
    typeof account !== "string" ||
    (typeof epoch !== "string" && epoch !== null) ||
    !isCounter(position) ||
    // Without its epoch, a position says nothing.
    (epoch === null && position !== 0) ||
    sentAt === null ||
    !isCounter(format) ||
    format < 1 ||
    !Array.isArray(changes)
  )
    throw invalid()
  return {
    account: account.toLowerCase(),
    epoch: epoch && epoch.toLowerCase(),
    position,
    sentAt,
    changes: changes.map((change) => {
      const read = readChange(change)
      if (!read) throw invalid()
      return read
    }),
  }
}
