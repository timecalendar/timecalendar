import { ACCOUNT_LIMITS } from "../../limits"
import {
  type AnyChange,
  type Fields,
  isKnownKind,
  KINDS,
  type LocalRecord,
  type QueueRow,
  type RecordRef,
  type RefusalReason,
  type Snapshot,
} from "../contract"
import { isMove, isWaiting, keyOf } from "./rows"

/** A little under the limit of the server, for the rest of the message. */
export const MOST_BYTES = Math.floor(ACCOUNT_LIMITS.messageBytes * 0.95)

/** In UTF-8, as the server counts it. */
function getByteLength(text: string): number {
  let bytes = text.length
  for (let index = 0; index < text.length; index += 1) {
    const unit = text.charCodeAt(index)
    // The two halves of an emoji are 4 bytes together.
    const isHalf = unit >= 0xd800 && unit <= 0xdfff
    if (unit > 0x7ff && !isHalf) bytes += 2
    else if (unit > 0x7f) bytes += 1
  }
  return bytes
}

/** This version can say what the row says. Another one waits for an update. */
function isKnown({ kind, action, fields }: QueueRow): boolean {
  if (!isKnownKind(kind)) return false
  const known: readonly string[] = KINDS[kind].fields
  return action !== "set" || fields.every((field) => known.includes(field))
}

/**
 * The rows to send, the oldest first, after two that go before all of them:
 *
 * - the removals of calendars. The account has one calendar for a subscription,
 *   so it would merge a new copy into the one that the student removes.
 * - the values of a calendar that are only sent again. The server counts what a
 *   request already wrote as seen, so they would replace the edits of another
 *   calendar that this request merges into it.
 *
 * The edits of a new item go right behind its creation, which already carries
 * their values: the account takes both together unless the message is full.
 *
 * The moves of the tasks go before the deletions of the events. The account deletes
 * the tasks that it has on the event, and a task may have left this event while the
 * deletion waited: only its latest move is in the queue, behind the deletion.
 */
export function getSendable(queue: readonly QueueRow[]): readonly QueueRow[] {
  // Without its creation, an edit means nothing to the server.
  const isHeld = new Set(
    queue
      .filter((row) => row.action === "create" && row.refused.length > 0)
      .map(keyOf),
  )
  const rows = queue.filter(
    (row) =>
      isWaiting(row) &&
      isKnown(row) &&
      !(row.action === "set" && isHeld.has(keyOf(row))),
  )
  // A repair may create an item whose edits already waited: it goes first.
  const creations = new Map(
    rows
      .filter(({ action }) => action === "create")
      .map((row) => [keyOf(row), row]),
  )
  const getRank = (row: QueueRow) => {
    if (row.kind !== "calendar") return 2
    if (row.action === "delete") return 0
    const isSentAgain =
      row.at === null && (creations.get(keyOf(row))?.at ?? null) === null
    return isSentAgain ? 1 : 2
  }
  const ordered = [0, 1, 2].flatMap((rank) =>
    rows.filter((row) => getRank(row) === rank),
  )
  const edits = new Map<QueueRow, QueueRow[]>()
  for (const row of rows) {
    const creation = row.action === "set" && creations.get(keyOf(row))
    if (!creation) continue
    const others = edits.get(creation)
    if (others) others.push(row)
    else edits.set(creation, [row])
  }
  // Without its creation, the account would not know the task that moves.
  const moves = rows.filter((row) => isMove(row) && !creations.has(keyOf(row)))
  const sendable = new Set<QueueRow>()
  for (const row of ordered) {
    if (sendable.has(row)) continue
    if (row.kind === "personalEvent" && row.action === "delete")
      for (const move of moves) sendable.add(move)
    // Not before a deletion that was first: it would take the new text away.
    const creation =
      row.action === "delete" ? undefined : creations.get(keyOf(row))
    if (creation) {
      sendable.add(creation)
      for (const edit of edits.get(creation) ?? [])
        if (getRank(edit) === getRank(row)) sendable.add(edit)
    }
    sendable.add(row)
  }
  return [...sendable]
}

export type Outgoing = {
  readonly changes: readonly AnyChange[]
  /** The value is no longer on this device: there is nothing to send. */
  readonly emptied: readonly QueueRow[]
  /** Refused here, because no message could carry it. */
  readonly refused: readonly {
    readonly row: QueueRow
    readonly reason: RefusalReason
  }[]
}

const getValues = (row: QueueRow, record: LocalRecord): Fields =>
  Object.fromEntries(
    row.fields.flatMap((field) => {
      const value = record.fields[field]
      return value === undefined ? [] : [[field, value] as const]
    }),
  )

function toChange(
  { kind, record, id, action, at, seen, replaces }: QueueRow,
  set: Fields,
  link: string | undefined,
): AnyChange {
  return {
    id,
    kind,
    record,
    at,
    seen,
    ...(replaces.length > 0 && { replaces }),
    ...(action === "delete" ? { delete: true } : { set }),
    ...(link !== undefined && { link }),
  }
}

/**
 * The changes of one request, in the order of `getSendable`, up to `mostBytes`. The
 * snapshot holds the records of every row to send. A value that cannot be read
 * is never sent as an empty one.
 */
export function getOutgoing(
  { queue, records }: Pick<Snapshot, "queue" | "records">,
  mostBytes: number,
): Outgoing {
  const byKey = new Map(records.map((record) => [keyOf(record), record]))
  const outgoing = {
    changes: [] as AnyChange[],
    emptied: [] as QueueRow[],
    refused: [] as { row: QueueRow; reason: RefusalReason }[],
  }
  let bytes = 0
  for (const row of getSendable(queue)) {
    const record = byKey.get(keyOf(row))
    const values = record ? getValues(row, record) : {}
    if (row.action !== "delete" && Object.keys(values).length === 0) {
      // A class mark known by its id only has no field to begin with.
      // An edit without a value is no change, and the server refuses it.
      if (!record || row.action === "set" || row.fields.length > 0) {
        outgoing.emptied.push(row)
        continue
      }
    }
    const isNewCalendar = row.kind === "calendar" && row.action === "create"
    const link = isNewCalendar ? record?.calendar?.token : undefined
    if (isNewCalendar && link === undefined) {
      outgoing.refused.push({ row, reason: "calendar_not_found" })
      continue
    }
    const change = toChange(row, values, link)
    const size = getByteLength(JSON.stringify(change)) + 1
    if (size > mostBytes) {
      outgoing.refused.push({ row, reason: "record_too_large" })
      continue
    }
    if (bytes + size > mostBytes) break
    bytes += size
    outgoing.changes.push(change)
  }
  return outgoing
}

/** The items whose values the next request needs. */
export const getRefsToSend = (
  queue: readonly QueueRow[],
): readonly RecordRef[] => [
  ...new Map(
    getSendable(queue).map(({ kind, record }) => [
      keyOf({ kind, record }),
      { kind, record },
    ]),
  ).values(),
]
