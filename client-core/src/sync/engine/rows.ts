import { ACCOUNT_LIMITS } from "../../limits"
import type { Json, QueueRow, RecordRef, Refusal } from "../contract"

/** One text for a record, whatever its kind and id contain. */
export const keyOf = ({ kind, record }: RecordRef): string =>
  JSON.stringify([kind, record])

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

/** A repair has no time: it is before everything that a student typed. */
export const timeOf = ({ at }: QueueRow): number =>
  at === null ? 0 : Date.parse(at)

/** A deletion that no download may undo. */
export const isDeleting = (row: QueueRow): boolean =>
  row.action === "delete" && row.refused.length === 0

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
 * The rows of an item without this creation, which is over. A field typed again
 * since has its own edit. The others get one each, with the time of the creation.
 */
export function splitCreation(
  rows: readonly QueueRow[],
  creation: QueueRow,
  newId: () => string,
): readonly QueueRow[] {
  const others = rows.filter((row) => row !== creation)
  const isEdited = new Set(others.flatMap(({ fields }) => fields))
  const own = toEdits(creation).filter(
    ({ fields: [field = ""] }) => !isEdited.has(field),
  )
  return [...own.map((row) => renew(row, newId())), ...others]
}

/**
 * The account refused a calendar that the server had lost, and has it by now:
 * another device added it again. The creation is over. What was refused only
 * because of it is sent, each value with its own time. Every other refusal
 * stays. Null when there is no such creation.
 */
export function sendRefused(
  rows: readonly QueueRow[],
  newId: () => string,
): readonly QueueRow[] | null {
  const creation = rows.find(
    ({ action, refused }) =>
      action === "create" &&
      refused.some(({ reason }) => reason === "calendar_not_found"),
  )
  if (!creation) return null
  const isBehind = ({ refused }: QueueRow) =>
    refused.some(({ reason }) => reason === "incomplete")
  return splitCreation(rows, creation, newId).map((row) =>
    isBehind(row) ? renew(row, newId()) : row,
  )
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
