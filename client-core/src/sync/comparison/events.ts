import type { AnyRecord, Fields, Json, LocalRecord } from "../contract"
import type { InAccount, Plan } from "./plan"
import { getEventOf, holdsUnknown, keyOf, textOf } from "./values"

const EVENT = "personalEvent"

const clean = (value: Json | undefined) => textOf(value).normalize("NFC")

const instantOf = (value: Json | undefined) => {
  const time = Date.parse(textOf(value))
  return Number.isNaN(time) ? clean(value) : time
}

/** Title, start, end and place. No place, a cleared one and "" are equal. */
function getMeetingKey(fields: Fields): string {
  const time = fields["time"] as { readonly [name: string]: Json } | undefined
  return JSON.stringify([
    clean(fields["title"]),
    instantOf(time?.["startsAt"]),
    instantOf(time?.["endsAt"]),
    clean(fields["location"]),
  ])
}

/**
 * Joining: a personal event typed on both sides is one event when title, start,
 * end and place are equal, and the descriptions are equal or one is empty (D04).
 * Each event meets one other at most: two equal ones here stay two. The tasks
 * of the event of this device follow it.
 */
export function joinEqualEvents(plan: Plan, account: InAccount) {
  // By what must be equal, then by description.
  const free = new Map<string, Map<string, AnyRecord[]>>()
  for (const [key, item] of account.live) {
    if (item.kind !== EVENT || plan.records.has(key)) continue
    const meeting = getMeetingKey(item.fields)
    const byDescription = free.get(meeting) ?? new Map<string, AnyRecord[]>()
    free.set(meeting, byDescription)
    const description = clean(item.fields["description"])
    const same = byDescription.get(description)
    if (same) same.push(item)
    else byDescription.set(description, [item])
  }
  if (free.size === 0) return

  const newIds = new Map<string, string>()
  const meet = (
    chooseDescription: (
      here: string,
      there: ReadonlyMap<string, unknown>,
    ) => string | undefined,
  ) => {
    for (const item of plan.records.values()) {
      if (item.kind !== EVENT || newIds.has(item.record)) continue
      // This version cannot say that what it does not know is the same (D04).
      if (holdsUnknown(item)) continue
      const key = keyOf(item)
      if (account.live.has(key) || account.deleted.has(key)) continue
      const there = free.get(getMeetingKey(item.fields))
      if (!there) continue
      const here = clean(item.fields["description"])
      const description = chooseDescription(here, there) ?? ""
      const candidates = there.get(description)
      const found = candidates?.shift()
      if (candidates?.length === 0) there.delete(description)
      if (found) newIds.set(item.record, found.record)
    }
  }
  // Equal descriptions first, so that an empty one does not take their place.
  meet((here) => here)
  meet((here, there) => (here === "" ? there.keys().next().value : ""))

  for (const item of plan.listRecords()) {
    const met = item.kind === EVENT ? newIds.get(item.record) : undefined
    if (met !== undefined) {
      plan.remove(keyOf(item))
      plan.put({ ...item, record: met })
    }
    moveTask(plan, item, newIds)
  }
}

function moveTask(
  plan: Plan,
  item: LocalRecord,
  newIds: ReadonlyMap<string, string>,
) {
  const event = getEventOf(item.kind, item.fields)
  const personalEvent = event === null ? undefined : newIds.get(event)
  if (personalEvent === undefined) return
  plan.put({ ...item, fields: { ...item.fields, owner: { personalEvent } } })
}
