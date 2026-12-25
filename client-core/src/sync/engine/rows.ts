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

/** A repair has no time: it is before everything that a student typed. */
export const timeOf = ({ at }: QueueRow): number =>
  at === null ? 0 : Date.parse(at)

/** A deletion that no download may undo. */
export const isDeleting = (row: QueueRow): boolean =>
  row.action === "delete" && row.refused.length === 0

/** A new item, or a calendar added again: it is neither accepted nor refused. */
export const isCreating = (row: QueueRow): boolean =>
  row.action === "create" && isWaiting(row)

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
