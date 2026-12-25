import { numberOfDay } from "../../events/days"
import {
  type DatedEvent,
  nameOf,
  openContent,
  readDateOf,
} from "../../events/families"
import { readRepeat } from "../../events/repeat"
import type { Fields, Json, LocalRecord } from "../contract"
import { getDerivedId } from "../engine/derivedIds"
import type { InAccount, Plan } from "./plan"
import { isObject, keyOf, knownFieldsOf, textOf } from "./values"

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

/** The first series that an item names, null when it names none. */
function getNamed({ kind, fields }: Item): string | null {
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
 * What names a family of this device names the one of the account instead. The id of a
 * mark is made from the name of its date, so a mark is written again under a new one.
 * An offer waits for the student, and what it gives back goes to the same family.
 */
export function renameFamilies(
  plan: Plan,
  families: ReadonlyMap<string, string>,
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
  for (const offer of plan.offers) {
    const fields = rename(offer, families)
    if (fields) plan.offer({ ...offer, fields })
  }
}

/** The fields under the new name, null when there is nothing to change. */
function rename(
  item: Item,
  families: ReadonlyMap<string, string>,
): Fields | null {
  const event = families.get(getNamed(item) ?? "")
  const name = FIELD_OF[item.kind]
  if (event === undefined || name === undefined) return null
  return {
    ...item.fields,
    [name]: { ...asObject(item.fields[name]), event },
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
  const repeat = readRepeat(fields["repeat"], anyClock)
  if (!repeat) return fields
  const day = nameOf(repeat, numberOfDay(repeat.from))
  return { ...fields, partOf: { event: record, day } }
}

/** Which day a rule gives does not depend on the hour, so any clock will do. */
const anyClock = () => () => 0

/**
 * The changed dates that a series of these items has: for the student they are in it.
 * One whose series is gone is an event like any other.
 */
export function findDatesOfSeries(
  items: Iterable<Pick<LocalRecord, "kind" | "record" | "fields">>,
): ReadonlySet<string> {
  const events: DatedEvent[] = []
  for (const { kind, record, fields } of items) {
    if (kind !== EVENT || !(hasRule({ fields }) || isMember({ fields })))
      continue
    const time = asObject(fields["time"])
    events.push({
      id: record,
      time: {
        startsAt: new Date(textOf(time?.["startsAt"])),
        endsAt: new Date(textOf(time?.["endsAt"])),
      },
      repeat: asObject(fields["repeat"]),
      partOf: asObject(fields["partOf"]),
    })
  }
  const { series } = openContent({ events, marks: [] }, anyClock)
  return new Set(
    series.flatMap(({ changed }) => changed.map(({ event }) => event.id)),
  )
}
