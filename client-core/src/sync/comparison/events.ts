import type {
  AnyRecord,
  Fields,
  Json,
  LocalRecord,
  OfferedText,
} from "../contract"
import {
  getDerivedId,
  getRestoredId,
  isDerivedIdFormat,
} from "../engine/derivedIds"
import { serializeEarlierTexts } from "../engine/earlierOffers"
import {
  findFirstSeries,
  getFamiliesHere,
  getFamiliesInAccount,
  getNamed,
  getPlace,
  getShift,
  getStart,
  hasRule,
  isMember,
  type NewName,
  rename,
  renameFamilies,
} from "./families"
import type { InAccount, Plan } from "./plan"
import {
  getEventOf,
  holdsUnknown,
  isObject,
  keyOf,
  textOf,
  toOrdered,
} from "./values"

const EVENT = "personalEvent"

const clean = (value: Json | undefined) => textOf(value).normalize("NFC")

const instantOf = (value: Json | undefined) => {
  const time = Date.parse(textOf(value))
  return Number.isNaN(time) ? clean(value) : time
}

/**
 * The name of the date that a member starts from or replaces, and that a first series
 * starts from. Null for any other event, or when it cannot be read.
 */
const getDateKey = (item: Event) => {
  const place = getStart(item) ?? getPlace(item)
  return place && JSON.stringify([place.event, place.day])
}

/**
 * Title, start, end and place. No place, a cleared one and "" are equal. The rule is a
 * part of it: an event that repeats never meets one that does not, nor one with another
 * rule.
 */
function getMeetingKey(fields: Fields, repeat = fields["repeat"]): string {
  const time = fields["time"] as { readonly [name: string]: Json } | undefined
  return JSON.stringify([
    clean(fields["title"]),
    instantOf(time?.["startsAt"]),
    instantOf(time?.["endsAt"]),
    clean(fields["location"]),
    toOrdered(repeat ?? null),
  ])
}

/**
 * Of a series that begins its family. Moved to its days or typed on them, it shows the
 * same dates, so `shift` is left out: the names of its dates move with it instead. A rule
 * that this version cannot read compares whole.
 */
const getFirstKey = (item: Event) => {
  const repeat = item.fields["repeat"]
  return getShift(item) === null || !isObject(repeat)
    ? getMeetingKey(item.fields)
    : getMeetingKey(item.fields, { ...repeat, shift: 0 })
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

const getEvent = (items: ReadonlyMap<string, Event>, record: string) =>
  items.get(keyOf({ kind: EVENT, record }))

const shiftOf = (items: ReadonlyMap<string, Event>, record: string) => {
  const item = getEvent(items, record)
  return (item && getShift(item)) ?? 0
}

/**
 * Joining: a personal event typed on both sides is one event (D04), and its tasks follow
 * it. A series meets as a whole: the series that begin their family meet, then what names
 * one of the device has the name of the family of the account, then the other series and
 * the changed dates of the same date meet, by the same rules.
 */
export function joinEqualEvents(plan: Plan, account: InAccount) {
  const began = {
    here: findFirstSeries(plan.records.values()),
    account: findFirstSeries(account.live.values()),
  }
  // The other side already has a part of this family, so it is not one typed twice. With
  // another name, or with a second first series, dates of one would hide dates of the other.
  const knownElsewhere = {
    here: new Set([
      ...getFamiliesInAccount(account),
      ...began.account.values(),
    ]),
    account: new Set([...getFamiliesHere(plan), ...began.here.values()]),
  }
  const firsts = meetEvents({
    plan,
    account,
    getKey: (item, side) => {
      const family = began[side].get(item.record)
      if (family !== undefined)
        return knownElsewhere[side].has(family) ? null : getFirstKey(item)
      return hasRule(item) || isMember(item) ? null : getMeetingKey(item.fields)
    },
  })
  const families = new Map<string, NewName>()
  for (const [record, met] of firsts) {
    const family = began.here.get(record)
    if (family === undefined) continue
    // It is not the id that was met when the series of the account came back.
    const event = began.account.get(met) ?? met
    const days = shiftOf(plan.records, record) - shiftOf(account.live, met)
    families.set(family, { event, days })
  }
  renameFamilies(plan, families)
  renameOffers(plan, account, families)

  const metFirst = {
    here: new Set(firsts.keys()),
    account: new Set(firsts.values()),
  }
  const members = meetEvents({
    plan,
    account,
    getKey: (item, side) => {
      const date = metFirst[side].has(item.record) ? null : getDateKey(item)
      return date && `${date}\n${getMeetingKey(item.fields)}`
    },
  })

  const newIds = new Map([...firsts, ...members])
  if (newIds.size === 0) return
  for (const item of plan.listRecords()) {
    const met = item.kind === EVENT ? newIds.get(item.record) : undefined
    if (met !== undefined) {
      plan.remove(keyOf(item))
      const there = getEvent(account.live, met)
      plan.put({ ...item, record: met, fields: takePlace(item, there) })
    }
    const task = moveTask(item, (event) => newIds.get(event))
    if (task !== item) plan.put(task)
  }
  moveOfferedTasks(plan, newIds)
}

/**
 * Two series that met may have another `shift`, or one of them came back and says its
 * family. The names here are those of the account by now, so its place is the right one.
 */
function takePlace({ fields }: LocalRecord, there: Event | undefined): Fields {
  const theirs: Fields = there?.fields ?? {}
  const { partOf, repeat } = theirs
  const own = Object.entries(fields).filter(([name]) => name !== "partOf")
  return {
    ...Object.fromEntries(own),
    ...(partOf !== undefined && { partOf }),
    ...(repeat !== undefined && { repeat }),
  }
}

/**
 * An offer waits for the student, and what it gives back goes to the same family. The
 * line of an earlier text has an id made from its text (`getEarlierId`), and a rule that
 * moved is another text: under its old id, the next deletion of this text would offer it
 * twice. The item can also be live again, without a line of its own. An event that is
 * back is found by the id of its line, so that one stays.
 */
function renameOffers(
  plan: Plan,
  { live }: InAccount,
  families: ReadonlyMap<string, NewName>,
) {
  if (families.size === 0 || plan.offerIndex.size === 0) return
  const { offers } = plan
  const renamed: {
    readonly index: number
    readonly offer: OfferedText
    readonly fields: Fields
  }[] = []
  for (let index = 0; index < offers.length; index += 1) {
    const offer = offers[index]
    if (!offer) continue
    const fields = rename(offer, families)
    if (fields) renamed.push({ index, offer, fields })
  }
  if (renamed.length === 0) return

  type CandidateIndex = {
    readonly byKindAndFamily: Map<string, Set<string>>
    readonly byKind: Map<string, Set<string>>
    readonly detachedEvents: Set<string>
  }
  let candidates: CandidateIndex | null = null
  const getCandidates = (): CandidateIndex => {
    if (candidates) return candidates
    const byKindAndFamily = new Map<string, Set<string>>()
    const byKind = new Map<string, Set<string>>()
    const detachedEvents = new Set<string>()
    const newFamilies = new Set<string>()
    for (const { event } of families.values()) newFamilies.add(event)
    const addTo = (
      map: Map<string, Set<string>>,
      key: string,
      value: string,
    ) => {
      let set = map.get(key)
      if (!set) {
        set = new Set()
        map.set(key, set)
      }
      set.add(value)
    }
    const indexItem = (one: {
      readonly kind: string
      readonly record: string
      readonly fields: Fields
    }) => {
      addTo(byKind, one.kind, one.record)
      const named = getNamed(one)
      if (named !== null) {
        if (families.has(named) || newFamilies.has(named))
          addTo(byKindAndFamily, `${one.kind}\n${named}`, one.record)
      } else if (one.kind === EVENT && one.fields["partOf"] === null) {
        detachedEvents.add(one.record)
      }
      if (
        one.kind === EVENT &&
        (families.has(one.record) || newFamilies.has(one.record))
      ) {
        addTo(byKindAndFamily, `${EVENT}\n${one.record}`, one.record)
      }
    }
    for (const one of offers) indexItem(one)
    for (const one of plan.records.values()) indexItem(one)
    for (const one of live.values()) indexItem(one)
    candidates = { byKindAndFamily, byKind, detachedEvents }
    return candidates
  }

  const getId = (offer: OfferedText, fields: Fields) => {
    const { kind, record } = offer
    if (!isDerivedIdFormat(record)) return record
    const oldTextJson = serializeEarlierTexts(offer)
    const newTextJson = serializeEarlierTexts({ ...offer, fields })
    if (newTextJson === oldTextJson) return record
    const back = keyOf({ kind, record: getRestoredId(offer) })
    if (plan.records.has(back) || live.has(back)) return record
    const oldFamily = getNamed(offer) ?? (families.has(record) ? record : null)
    const newFamily = oldFamily !== null ? families.get(oldFamily)?.event : null
    const { byKindAndFamily, byKind, detachedEvents } = getCandidates()
    const checked = new Set<string>()
    const findMatch = (bucket: ReadonlySet<string> | undefined) => {
      if (!bucket) return undefined
      for (const candidateRecord of bucket) {
        if (checked.has(candidateRecord)) continue
        checked.add(candidateRecord)
        if (
          getDerivedId("earlier", kind, candidateRecord, oldTextJson) === record
        )
          return candidateRecord
      }
      return undefined
    }
    const matched =
      (oldFamily !== null
        ? findMatch(byKindAndFamily.get(`${kind}\n${oldFamily}`))
        : undefined) ??
      (newFamily !== null && newFamily !== undefined
        ? findMatch(byKindAndFamily.get(`${kind}\n${newFamily}`))
        : undefined) ??
      (kind === EVENT ? findMatch(detachedEvents) : undefined) ??
      findMatch(byKind.get(kind))
    return matched !== undefined
      ? getDerivedId("earlier", kind, matched, newTextJson)
      : record
  }

  const lines = [...offers]
  for (const { index, offer, fields } of renamed) {
    lines[index] = { ...offer, fields, record: getId(offer, fields) }
  }
  // With one id for two lines, one of the texts would be lost.
  const isClear = new Set(lines.map(keyOf)).size === offers.length
  const anyRecordChanged =
    isClear &&
    renamed.some(({ index, offer }) => lines[index]!.record !== offer.record)
  if (!anyRecordChanged) {
    for (const { index, offer } of renamed) {
      plan.offer({ ...lines[index]!, record: offer.record })
    }
    return
  }
  for (const offer of offers) plan.dropOffer(offer)
  for (const line of lines) plan.offer(line)
}

/** The task with the event that its own one became, the same one when that one stays. */
function moveTask(
  task: LocalRecord,
  getNewId: (event: string) => string | undefined,
): LocalRecord {
  const event = getEventOf(task.kind, task.fields)
  const personalEvent = event === null ? undefined : getNewId(event)
  return personalEvent === undefined
    ? task
    : { ...task, fields: { ...task.fields, owner: { personalEvent } } }
}

/** A task that waits in a line goes back to the event that it had, or to nothing. */
function moveOfferedTasks(plan: Plan, newIds: ReadonlyMap<string, string>) {
  const getNewId = (record: string) =>
    newIds.get(record) ??
    // Its event was deleted, and is back under another id. That one met.
    (plan.records.has(keyOf({ kind: EVENT, record }))
      ? undefined
      : newIds.get(getRestoredId({ kind: EVENT, record })))
  for (const offer of plan.offers) {
    const { fields } = moveTask(offer, getNewId)
    const tasks = offer.tasks.map((task) => moveTask(task, getNewId))
    if (fields !== offer.fields || tasks.some((t, i) => t !== offer.tasks[i]))
      plan.offer({ ...offer, fields, tasks })
  }
}
