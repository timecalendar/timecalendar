import type { AnyRecord, Fields, Json, LocalRecord } from "../contract"
import {
  getFamiliesHere,
  getFamiliesInAccount,
  getPlace,
  hasRule,
  isMember,
  renameFamilies,
} from "./families"
import type { InAccount, Plan } from "./plan"
import { getEventOf, holdsUnknown, keyOf, textOf, toOrdered } from "./values"

const EVENT = "personalEvent"

const clean = (value: Json | undefined) => textOf(value).normalize("NFC")

const instantOf = (value: Json | undefined) => {
  const time = Date.parse(textOf(value))
  return Number.isNaN(time) ? clean(value) : time
}

/** The name of the date a member stands for. Null when it cannot be read. */
const getDateKey = (fields: Fields) => {
  const place = getPlace({ fields })
  return place && JSON.stringify([place.event, place.day])
}

/**
 * Title, start, end and place. No place, a cleared one and "" are equal. The rule is a
 * part of it: an event that repeats never meets one that does not, nor one with another
 * rule.
 */
function getMeetingKey(fields: Fields): string {
  const time = fields["time"] as { readonly [name: string]: Json } | undefined
  return JSON.stringify([
    clean(fields["title"]),
    instantOf(time?.["startsAt"]),
    instantOf(time?.["endsAt"]),
    clean(fields["location"]),
    toOrdered(fields["repeat"] ?? null),
  ])
}

type Event = LocalRecord | (AnyRecord & { readonly fields: Fields })

type Round = {
  readonly plan: Plan
  readonly account: InAccount
  /** What must be equal. Null for an event that meets no other in this round. */
  readonly getKey: (item: Event, side: "here" | "account") => string | null
}

/**
 * Two events are one when their key is equal, and the descriptions are equal or one is
 * empty (D04). Each one meets one other at most: two equal ones here stay two. Gives the
 * id in the account of each event of this device that met one.
 */
function meetEvents({ plan, account, getKey }: Round): Map<string, string> {
  const newIds = new Map<string, string>()
  // By what must be equal, then by description.
  const free = new Map<string, Map<string, AnyRecord[]>>()
  for (const [key, item] of account.live) {
    if (item.kind !== EVENT || plan.records.has(key)) continue
    const meeting = getKey(item, "account")
    if (meeting === null) continue
    const byDescription = free.get(meeting) ?? new Map<string, AnyRecord[]>()
    free.set(meeting, byDescription)
    const description = clean(item.fields["description"])
    const same = byDescription.get(description)
    if (same) same.push(item)
    else byDescription.set(description, [item])
  }
  if (free.size === 0) return newIds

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
      const there = free.get(getKey(item, "here") ?? "")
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
  return newIds
}

/**
 * Joining: a personal event typed on both sides is one event (D04), and its tasks follow
 * it. A series meets as a whole: the first series meet, then what names them has the
 * name of the family of the account, then the later series and the changed dates of the
 * same date meet, by the same rules.
 */
export function joinEqualEvents(plan: Plan, account: InAccount) {
  // The other side already has a part of this family, so it is not one typed twice. With
  // another name, or with a second first series, dates of one would hide dates of the other.
  const namedElsewhere = {
    here: getFamiliesInAccount(account),
    account: getFamiliesHere(plan),
  }
  const firsts = meetEvents({
    plan,
    account,
    getKey: (item, side) =>
      isMember(item) || (hasRule(item) && namedElsewhere[side].has(item.record))
        ? null
        : getMeetingKey(item.fields),
  })
  const families = plan
    .listRecords()
    .filter((item) => item.kind === EVENT && hasRule(item))
    .flatMap(({ record }) => {
      const met = firsts.get(record)
      return met === undefined ? [] : [[record, met] as const]
    })
  renameFamilies(plan, new Map(families))
  const members = meetEvents({
    plan,
    account,
    getKey: ({ fields }) => {
      const date = getDateKey(fields)
      return date && `${date}\n${getMeetingKey(fields)}`
    },
  })

  const newIds = new Map([...firsts, ...members])
  if (newIds.size === 0) return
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
