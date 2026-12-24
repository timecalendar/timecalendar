import type { Json, QueueRow, RecordRef, Refusal } from "../contract"

/** One text for a record, whatever its kind and id contain. */
export const keyOf = ({ kind, record }: RecordRef): string =>
  JSON.stringify([kind, record])

/** Not accepted yet, and nothing against sending it. */
export const isWaiting = (row: QueueRow): boolean =>
  row.accepted === null && row.refused.length === 0

/** The value on this device is the only one: no download may replace it. */
export const isOnlyHere = (row: QueueRow): boolean => row.accepted === null

/** A deletion that no download may undo. */
export const isDeleting = (row: QueueRow): boolean =>
  row.action === "delete" && row.refused.length === 0

/** A new item, or a calendar added again: it is neither accepted nor refused. */
export const isCreating = (row: QueueRow): boolean =>
  row.action === "create" && isWaiting(row)

/** Past this number the oldest are forgotten: the server refuses more. */
const MOST_REPLACED = 500

/** The ids of these rows and of all they replaced, the latest last. */
export function getReplaced(rows: readonly QueueRow[]): readonly string[] {
  const ids = rows.flatMap(({ replaces, id }) => [...replaces, id])
  return [...new Set(ids)].slice(-MOST_REPLACED)
}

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
