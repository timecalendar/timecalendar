import { dayOfNumber, isDay, numberOfDay } from "../../events/days"
import {
  type DatedEvent,
  nameOf,
  openContent,
  readDateOf,
} from "../../events/families"
import { type DateOf, readRepeat } from "../../events/repeat"
import type { Fields, Json, LocalRecord } from "../contract"
import { getDerivedId } from "../engine/derivedIds"
import type { InAccount, Plan } from "./plan"
import { holdsUnknown, isObject, keyOf, knownFieldsOf, textOf } from "./values"

// A family is a first series and all that names it: its later series, its changed dates
// and the marks of its dates (`src/events/families.ts`).

const EVENT = "personalEvent"
const MARK = "dateMark"

type Item = { readonly kind: string; readonly fields: Fields }

const asObject = (
  value: Json | undefined,
): { readonly [name: string]: Json } | null => (isObject(value) ? value : null)

export const hasRule = ({ fields }: Pick<Item, "fields">) =>
  (fields["repeat"] ?? null) !== null

/** It names a family, also when this version cannot read which one. */
export const isMember = ({ fields }: Pick<Item, "fields">) =>
  (fields["partOf"] ?? null) !== null

/** The name of the date that a member starts from or replaces, null for any other item. */
export const getPlace = ({ fields }: Pick<Item, "fields">) =>
  readDateOf(asObject(fields["partOf"]))

const FIELD_OF: { readonly [kind: string]: string } = {
  [EVENT]: "partOf",
  [MARK]: "date",
}

type Stored = Pick<LocalRecord, "kind" | "record" | "fields">

/**
 * The family that an event with a rule is in, and the name of its first date there. Null
 * for any other item, and when this version cannot read which family.
 */
export function getStart(item: Stored): DateOf | null {
  if (item.kind !== EVENT || !hasRule(item)) return null
  if (isMember(item)) return getPlace(item)
  // Of a rule that this version cannot read, nobody knows the first day.
  return { event: item.record, day: getFirstName(item) ?? "" }
}

/**
 * The series that begin their family, by id, each with the name of the family: the first
 * series, or the one that came back in its place. It is the only one that starts on the
 * first day of the family. With two of them, nobody can say which.
 */
export function findFirstSeries(
  items: Iterable<Stored>,
): ReadonlyMap<string, string> {
  const firsts = new Map<string, { day: string; records: string[] }>()
  for (const item of items) {
    const start = getStart(item)
    if (!start) continue
    const { event, day } = start
    const first = firsts.get(event)
    if (!first || day < first.day)
      firsts.set(event, { day, records: [item.record] })
    else if (day === first.day) first.records.push(item.record)
  }
  return new Map(
    [...firsts].flatMap(([family, { records }]) =>
      records.length === 1 ? records.map((one) => [one, family] as const) : [],
    ),
  )
}

const getRule = ({ fields }: Pick<Item, "fields">) =>
  readRepeat(fields["repeat"], anyClock)

/** By how many days a series was moved as a whole, null when nobody can read it. */
export const getShift = (item: Pick<Item, "fields">) =>
  getRule(item)?.shift ?? null

function getFirstName(item: Pick<Item, "fields">) {
  const repeat = getRule(item)
  return repeat && nameOf(repeat, numberOfDay(repeat.from))
}

/** The first series that an item names, null when it names none. */
export function getNamed({ kind, fields }: Item): string | null {
  const name = FIELD_OF[kind]
  const place = name === undefined ? null : asObject(fields[name])
  const { event } = (place ?? {}) as { readonly event?: Json }
  return typeof event === "string" ? event : null
}

const getAllNamed = (items: Iterable<Item>): ReadonlySet<string> =>
  new Set([...items].flatMap((item) => getNamed(item) ?? []))

export const getFamiliesHere = (plan: Plan) =>
  getAllNamed(plan.records.values())

/** Also those that a deleted item of the account was in. */
export const getFamiliesInAccount = ({ live, deleted }: InAccount) =>
  getAllNamed([
    ...live.values(),
    ...[...deleted.values()].map(({ kind, discarded = {} }) => ({
      kind,
      fields: discarded,
    })),
  ])

/**
 * The marks that only this device has, and whose family has no event left, here or in the
 * account. Such a mark hides nothing, and it can be about the series of another student.
 */
export function dropLostMarks(plan: Plan, { live }: InAccount) {
  const items = [...plan.records.values(), ...live.values()]
  const events = items.filter(({ kind }) => kind === EVENT)
  const ids = events.map(({ record }) => record)
  const families = new Set([...ids, ...getAllNamed(events)])
  for (const item of plan.listRecords()) {
    const key = keyOf(item)
    if (item.kind !== MARK || live.has(key) || holdsUnknown(item)) continue
    const family = getNamed(item)
    if (family !== null && !families.has(family)) plan.remove(key)
  }
}

/**
 * What a family of this device is in the account. A date has a name `days` later there
 * when its series was moved by fewer days: both show it on the same day.
 */
export type NewName = { readonly event: string; readonly days: number }

/**
 * What names a family of this device names the one of the account instead. The id of a
 * mark is made from the name of its date, so a mark is written again under a new one.
 */
export function renameFamilies(
  plan: Plan,
  families: ReadonlyMap<string, NewName>,
) {
  if (families.size === 0) return
  for (const item of plan.listRecords()) {
    const fields = rename(item, families)
    if (!fields) continue
    if (item.kind !== MARK) {
      plan.put({ ...item, fields })
      continue
    }
    plan.remove(keyOf(item))
    plan.put({ ...item, record: getMarkId(fields) ?? item.record, fields })
  }
}

/** The fields under the new name, null when there is nothing to change. */
export function rename(
  item: LocalRecord,
  families: ReadonlyMap<string, NewName>,
): Fields | null {
  const { kind, record } = item
  // Nothing says which family the first series itself began: without its name, a line of
  // it would come back beside the series that met.
  const fields = families.has(record) ? keepFamily(item) : item.fields
  const now = families.get(getNamed({ kind, fields }) ?? "")
  const name = FIELD_OF[kind]
  if (now === undefined || name === undefined) return null
  const { event, days } = now
  const place = asObject(fields[name])
  const day = place?.["day"]
  const repeat = asObject(fields["repeat"])
  const shift = repeat?.["shift"]
  return {
    ...fields,
    [name]: {
      ...place,
      event,
      ...(isDay(day) && { day: dayOfNumber(numberOfDay(day) + days) }),
    },
    // A later series stays on its days, whatever they are called.
    ...(typeof shift === "number" && {
      repeat: { ...repeat, shift: shift - days },
    }),
  }
}

function getMarkId(fields: Fields): string | null {
  const date = readDateOf(asObject(fields["date"]))
  return date && getDerivedId(MARK, date.event, date.day)
}

/**
 * What an event says when it comes back, or when its text moves to a line of its own: it
 * then has a new id, which nothing names. A series says the family it began and the day it
 * had there, so its hidden dates stay hidden, its changed dates replace theirs, and the
 * later series still end it. One that named a family goes on naming it. With `partOf`
 * alone in the account, a joining could take a rule from another device, so an event that
 * names a family always says its rule too. An app without a place for `partOf` leaves all
 * this to its update.
 */
export function keepFamily({ kind, record, fields }: LocalRecord): Fields {
  if (kind !== EVENT || !knownFieldsOf(kind).includes("partOf")) return fields
  if (isMember({ fields }))
    return fields["repeat"] === undefined ? { ...fields, repeat: null } : fields
  const day = getFirstName({ fields })
  return day === null ? fields : { ...fields, partOf: { event: record, day } }
}

type NamedEvent = DatedEvent & { readonly title: string }

/** The events that are a series or a date of one, as `src/events` reads them. */
export function toDatedEvents(items: Iterable<Stored>): readonly NamedEvent[] {
  const events: NamedEvent[] = []
  for (const { kind, record, fields } of items) {
    if (kind !== EVENT || !(hasRule({ fields }) || isMember({ fields })))
      continue
    const time = asObject(fields["time"])
    events.push({
      id: record,
      title: textOf(fields["title"]),
      time: {
        startsAt: new Date(textOf(time?.["startsAt"])),
        endsAt: new Date(textOf(time?.["endsAt"])),
      },
      repeat: asObject(fields["repeat"]),
      partOf: asObject(fields["partOf"]),
    })
  }
  return events
}

/** Which day a rule gives does not depend on the hour, so any clock will do. */
const anyClock = () => () => 0

/**
 * The changed dates that a series of these items has: for the student they are in it.
 * One whose series is gone is an event like any other.
 */
export function findDatesOfSeries(
  items: Iterable<Stored>,
): ReadonlySet<string> {
  const events = toDatedEvents(items)
  const { series } = openContent({ events, marks: [] }, anyClock)
  return new Set(
    series.flatMap(({ changed }) => changed.map(({ event }) => event.id)),
  )
}
