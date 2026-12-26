import { ACCOUNT_LIMITS } from "../../limits"
import type {
  Json,
  QueueRow,
  RecordRef,
  Refusal,
  SyncMemory,
} from "../contract"

/** One text for a record, whatever its kind and id contain. */
export const keyOf = ({ kind, record }: RecordRef): string =>
  JSON.stringify([kind, record])

/**
 * What changes here goes to an account, now or once the student is back. Without
 * one, nothing is queued: the next account is compared with every item.
 */
export const hasAccount = (memory: SyncMemory | null): memory is SyncMemory =>
  memory !== null && memory.status !== "deleted"

/** Not accepted yet, and nothing against sending it. */
export const isWaiting = (row: QueueRow): boolean =>
  row.accepted === null && row.refused.length === 0

/** The value on this device is the only one: no download may replace it. */
export const isOnlyHere = (row: QueueRow): boolean => row.accepted === null

/**
 * A value that this version of the account does not know: it waits, or it was
 * accepted later. A device may hold a page from before its own change.
 */
export const isLaterThan = (row: QueueRow, version: number): boolean =>
  row.accepted === null || row.accepted > version

/**
 * Whether this device had received this version of a field when a value that waits was
 * typed there. The server compares the same two numbers. An older one gives no version,
 * so nobody can say it.
 */
export const isSeenBy = (
  rows: readonly QueueRow[],
  field: string,
  version: number | undefined,
): boolean =>
  version !== undefined &&
  rows
    .filter(isOnlyHere)
    .some(
      ({ at, fields, seen }) =>
        at !== null && fields.includes(field) && seen >= version,
    )

/** A repair has no time: it is before everything that a student typed. */
export const timeOf = ({ at }: QueueRow): number =>
  at === null ? 0 : Date.parse(at)

/** A deletion that no download may undo. */
export const isDeleting = (row: QueueRow): boolean =>
  row.action === "delete" && row.refused.length === 0

/** A task goes to another event, or to a class. */
export const isMove = ({ kind, action, fields }: QueueRow): boolean =>
  kind === "task" && action === "set" && fields.includes("owner")

/**
 * These lists as one, each with its oldest id first. The server reads 500 ids.
 * Past that, each list forgets its middle. Only an id that was sent matters:
 * offline, that is the first one, sent just before the network went and never
 * answered. The latest may be on their way too.
 */
export function joinReplaced(
  lists: readonly (readonly string[])[],
): readonly string[] {
  /** How far each id is from the nearest end of its list. */
  const places = new Map<string, number>()
  for (const ids of lists)
    ids.forEach((id, rank) => {
      const place = Math.min(rank, ids.length - 1 - rank)
      places.set(id, Math.min(place, places.get(id) ?? place))
    })
  const all = [...places]
  if (all.length <= ACCOUNT_LIMITS.replaces) return all.map(([id]) => id)
  const kept = new Set(
    [...all]
      .sort(([, a], [, b]) => a - b)
      .slice(0, ACCOUNT_LIMITS.replaces)
      .map(([id]) => id),
  )
  return all.flatMap(([id]) => (kept.has(id) ? [id] : []))
}

/** The ids of these rows and of all they replaced, the latest last. */
export const getReplaced = (rows: readonly QueueRow[]): readonly string[] =>
  joinReplaced(rows.map(({ replaces, id }) => [...replaces, id]))

/** The same row, answered. */
export const accept = (row: QueueRow, accepted: number): QueueRow => ({
  ...row,
  accepted,
  refused: [],
})

export const refuse = (
  row: QueueRow,
  refused: readonly Refusal[],
): QueueRow => ({ ...row, refused })

/** The same row under a new id, as if it was never sent. */
export const renew = (row: QueueRow, id: string): QueueRow => ({
  ...row,
  id,
  replaces: getReplaced([row]),
  accepted: null,
  refused: [],
})

/** The fields of a creation, as edits of their own. */
export const toEdits = (row: QueueRow): readonly QueueRow[] =>
  row.fields.map((field) => ({ ...row, action: "set", fields: [field] }))

/**
 * This row says all that the creation says of its fields: it is as recent, or its own
 * value was refused. One that the account took already goes with its page, and one that
 * only waited for the creation keeps its older time: neither says it.
 */
const speaksFor = (row: QueueRow, creation: QueueRow) =>
  isOnlyHere(row) &&
  (row.refused.some(({ reason }) => reason !== "incomplete") ||
    timeOf(row) >= timeOf(creation))

/**
 * The rows of an item without this creation, which is over. A field typed again
 * since has its own edit, and so has one whose earlier edit is as recent, or was
 * refused. The others get one each, with the time and the place of the creation: an
 * older edit, sent again after a restore, stays before them. So does a typed field that
 * the device itself wrote again since: that row has no time, and ends as an older one.
 */
export function splitCreation(
  rows: readonly QueueRow[],
  creation: QueueRow,
  newId: () => string,
): readonly QueueRow[] {
  const place = rows.indexOf(creation)
  const since = rows.slice(place + 1)
  const before = rows.slice(0, place).filter((row) => speaksFor(row, creation))
  const isTyped = (row: QueueRow) => !isOnlyHere(row) || row.at !== null
  const others = [
    ...before,
    ...since.filter((row) => isTyped(row) || speaksFor(row, creation)),
  ]
  const isEdited = new Set(others.flatMap(({ fields }) => fields))
  const own = toEdits(creation).filter(
    ({ fields: [field = ""] }) => !isEdited.has(field),
  )
  return [
    ...rows.slice(0, place),
    ...own.map((row) => renew(row, newId())),
    ...since,
  ]
}

/**
 * The account refused to create this item, because the server had lost its
 * calendar or because of a value, and has the item by now: another device gave it.
 * The creation is over. What waited only because of it is sent, each value with
 * its own time. A value that was refused itself stays so, alone. When the whole
 * item was refused, for a full account, it stays refused whatever else was. Null
 * when there is no such creation.
 */
export function sendRefused(
  rows: readonly QueueRow[],
  newId: () => string,
): readonly QueueRow[] | null {
  const creation = rows.find(
    ({ action, refused }) =>
      action === "create" &&
      refused.length > 0 &&
      refused.every(
        ({ field, reason }) =>
          reason === "calendar_not_found" || field !== null,
      ),
  )
  if (!creation) return null
  const isBehind = ({ refused }: QueueRow) =>
    refused.some(({ reason }) => reason === "incomplete")
  const getOwnRefusals = ({ fields }: QueueRow) =>
    creation.refused.filter(({ field }) => fields.includes(field ?? ""))
  return splitCreation(rows, creation, newId).map((row) => {
    if (!rows.includes(row)) return refuse(row, getOwnRefusals(row))
    return isBehind(row) ? renew(row, newId()) : row
  })
}

/** Equal values, whatever the order of the names in an object. */
export function isSame(a: Json | undefined, b: Json | undefined): boolean {
  if (a === b) return true
  if (typeof a !== "object" || typeof b !== "object" || !a || !b) return false
  const [left, right] = [Object.entries(a), Object.entries(b)]
  return (
    Array.isArray(a) === Array.isArray(b) &&
    left.length === right.length &&
    left.every(
      ([name, value]) =>
        Object.hasOwn(b, name) &&
        isSame(value, (b as { readonly [name: string]: Json })[name]),
    )
  )
}
