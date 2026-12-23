import { generateKeyBetween } from "fractional-indexing"
import type { SyncClient } from "./client.ts"

type Items = [key: string, position: string][]
/** Plain string order, then id. Never localeCompare. */
export function orderedItems(client: Pick<SyncClient, "store">, eventUid: string): Items {
  return [...client.store.list("checklistItem")].filter(([, d]) => d.eventUid === eventUid)
    .map(([key, d]): [string, string] => [key, String(d.position)])
    .sort((a, b) => (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : a[0] < b[0] ? -1 : 1))
}

export const positionAtEnd = (items: Items) => generateKeyBetween(items.at(-1)?.[1] ?? null, null)

/** The fields to save so that `key` lands at `index`. Usually one item; more only when neighbours share a position. */
export function planMove(items: Items, key: string, index: number): Items {
  const rest = items.filter(([k]) => k !== key)
  let previous = rest[index - 1]?.[1] ?? null
  const plan: Items = []
  let after = index
  while (after < rest.length && previous !== null && rest[after]![1] <= previous) after++
  const limit = rest[after]?.[1] ?? null
  for (const id of [key, ...rest.slice(index, after).map(([k]) => k)]) {
    previous = generateKeyBetween(previous, limit)
    plan.push([id, previous])
  }
  return plan
}
