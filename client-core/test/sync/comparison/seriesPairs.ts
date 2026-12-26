import {
  datesBetween,
  type DateOf,
  type DatedEvent,
  intlClock,
  type Repeat,
} from "../../../src/events"
import type { AnyRecord, Fields, LocalRecord } from "../../../src/sync/contract"
import { getDerivedId } from "../../../src/sync/engine"
import { getRestoredId } from "../../../src/sync/engine/derivedIds"
import { id } from "../examples/data"
import { type Compared, item } from "./helpers"
import { createRandom } from "./pairs"

// Families of repeating events on a device and in an account, at random: a rule, later
// series, changed dates, marks, notes and tasks. Then what must be true once the device
// has joined, from docs/projects/repeating-events/design.md. No code of the comparison is
// used here: which event became which one is read from where its task went, and which
// series begins its family is found again from the rules and the names.

type Random = ReturnType<typeof createRandom>
type Item = Pick<LocalRecord, "kind" | "record" | "fields">

const DAY = 24 * 60 * 60 * 1000
const FIRST = "2026-10-20"
const plus = (day: string, days: number) =>
  new Date(Date.parse(day) + days * DAY).toISOString().slice(0, 10)
/** The names of eight dates, all given by each of the rules. */
const NAMES = [0, 7, 14, 21, 28, 35, 42, 49].map((days) =>
  plus(FIRST, days),
) as [string, ...string[]]
const RULES: readonly [Partial<Repeat>, ...Partial<Repeat>[]] = [
  { every: 1, unit: "week" },
  { every: 1, unit: "week", until: "2026-12-08" },
  { every: 7, unit: "day" },
]
const TITLES = ["Natation", "Piscine"] as const
const NOTES = ["", "", "Bonnet", "Lunettes"] as const

const ruleOf = (
  random: Random,
  from: string,
  shift: number,
): Fields[string] => ({
  weekdays: null,
  until: null,
  zone: "Europe/Paris",
  ...random.pick(RULES),
  from: plus(from, shift),
  shift,
})

/** Few values, so that two sides often have the same. */
function textsOf(random: Random, day: string): Fields {
  const hour = random.chance(0.9) ? "16" : "17"
  const note = random.pick(NOTES)
  return {
    title: random.chance(0.8) ? TITLES[0] : TITLES[1],
    color: "#2F6FED",
    time: {
      startsAt: `${day}T${hour}:00:00.000Z`,
      endsAt: `${day}T${hour}:45:00.000Z`,
    },
    ...(random.chance(0.8) && { location: "Bassin" }),
    ...(note && { description: note }),
  }
}

const EVENT = "personalEvent"
const markOf = (date: DateOf, hidden: boolean) =>
  item("dateMark", getDerivedId("dateMark", date.event, date.day), {
    date,
    hidden,
  })

function createFamily(random: Random, newId: () => string): LocalRecord[] {
  const family = newId()
  const items: LocalRecord[] = []
  const add = (record: string, fields: Fields) =>
    items.push(item(EVENT, record, fields))
  // Now and then its first series was deleted.
  if (random.chance(0.9)) {
    const shift = random.chance(0.2) ? 1 : 0
    add(family, {
      ...textsOf(random, plus(FIRST, shift)),
      repeat: ruleOf(random, FIRST, shift),
    })
  }
  const days = (part: number) => NAMES.filter(() => random.chance(part))
  // Now and then one that starts before the first series, as two devices may leave it.
  const early = random.chance(0.03) ? [plus(FIRST, -7)] : []
  for (const day of [...early, ...days(0.12)]) {
    const partOf = { event: family, day }
    add(newId(), {
      ...textsOf(random, day),
      repeat: ruleOf(random, day, 0),
      partOf,
    })
  }
  for (const day of days(0.2)) {
    const partOf = { event: family, day }
    const record = random.chance(0.6)
      ? getDerivedId("changedDate", family, day)
      : newId()
    add(record, { ...textsOf(random, day), repeat: null, partOf })
  }
  for (const day of days(0.2))
    items.push(markOf({ event: family, day }, random.chance(0.8)))
  return items
}

const dateNamed = ({ kind, fields }: Item) =>
  (kind === EVENT
    ? fields["partOf"]
    : kind === "dateMark"
      ? fields["date"]
      : null) as DateOf | null | undefined
const ruleIn = ({ fields }: Item) =>
  fields["repeat"] as Repeat | null | undefined
const ownerOf = ({ kind, fields }: Item) =>
  kind === "task"
    ? ((fields["owner"] as { personalEvent?: string }).personalEvent ?? null)
    : null

/** The name that an item has or gives: a first series starts from one too. */
const placeOf = (one: Item): DateOf | null => {
  const rule = ruleIn(one)
  const first = rule && {
    event: one.record,
    day: plus(rule.from, -rule.shift),
  }
  return dateNamed(one) ?? first ?? null
}

type NewName = { readonly event: string; readonly days: number }

/** An item that names a family names this one instead, and its dates `days` later. */
function rename(one: LocalRecord, { event, days }: NewName): LocalRecord {
  const date = dateNamed(one)
  if (!date) return one
  const named = { event, day: plus(date.day, days) }
  if (one.kind === "dateMark")
    return markOf(named, one.fields["hidden"] === true)
  return withShift(
    { ...one, fields: { ...one.fields, partOf: named } },
    (shift) => shift - days,
  )
}

function withShift(
  one: LocalRecord,
  change: (shift: number) => number,
): LocalRecord {
  const repeat = ruleIn(one)
  if (!repeat) return one
  const moved = { ...repeat, shift: change(repeat.shift) }
  return { ...one, fields: { ...one.fields, repeat: moved } }
}

/**
 * The same calendar with other names, `days` earlier: typed on another day at first, then
 * moved as a whole to the same one.
 */
export const nameEarlier = (
  items: readonly LocalRecord[],
  days: number,
): LocalRecord[] =>
  items.map((one) => {
    const date = dateNamed(one)
    return date
      ? rename(one, { event: date.event, days: -days })
      : withShift(one, (shift) => shift + days)
  })

/** Its first series was deleted, then brought back from its line. */
function bringBack(
  family: readonly LocalRecord[],
  random: Random,
  newId: () => string,
): LocalRecord[] {
  const isBack = random.chance(0.3)
  return family.map((one) => {
    const partOf = placeOf(one)
    if (!isBack || !partOf || dateNamed(one)) return one
    // Twice, now and then: it then has an id made from another one.
    const record = random.chance(0.7) ? getRestoredId(one) : newId()
    return { ...one, record, fields: { ...one.fields, partOf } }
  })
}

/** Typed again on the other side, with ids of its own, and not always the same. */
function typeAgain(
  family: readonly LocalRecord[],
  random: Random,
  newId: () => string,
): LocalRecord[] {
  const isExact = random.chance(0.3)
  const event = newId()
  const first = family.find((one) => ruleIn(one) && !dateNamed(one))
  const again = family.map((one) => {
    if (one === first) return { ...one, record: event }
    const named = rename(one, { event, days: 0 })
    return one.kind === EVENT ? { ...named, record: newId() } : named
  })
  const days = random.chance(0.4) ? random.pick([-2, -1, 1, 2]) : 0
  if (isExact) return nameEarlier(again, days)
  const more = createFamily(random, newId).filter(dateNamed)
  const changed = again
    .filter((one) => one.record === event || random.chance(0.7))
    .map((one) =>
      one.kind === EVENT && random.chance(0.2)
        ? { ...one, fields: { ...one.fields, description: random.pick(NOTES) } }
        : one,
    )
  const extra = more
    .filter(() => random.chance(0.4))
    .map((one) => rename(one, { event, days: 0 }))
  const keys = new Set(changed.map(keyOf))
  const all = [...changed, ...extra.filter((one) => !keys.has(keyOf(one)))]
  return nameEarlier(all, days)
}

export const keyOf = ({ kind, record }: Pick<Item, "kind" | "record">) =>
  `${kind}/${record}`

/** As a database gives it back: the names of a rule in another order. */
const reorder = (one: LocalRecord): LocalRecord => {
  const { repeat } = one.fields
  if (!repeat) return one
  const turned = Object.fromEntries(Object.entries(repeat).toReversed())
  return { ...one, fields: { ...one.fields, repeat: turned } }
}

export type FamilyPair = {
  readonly here: readonly LocalRecord[]
  readonly there: readonly LocalRecord[]
}

export function createFamilies(seed: number): FamilyPair {
  const random = createRandom(seed)
  let count = 0
  const newId = () => id("e", (count += 1))
  const plain = () => {
    const fields = textsOf(random, random.pick(NAMES))
    return item(EVENT, newId(), fields)
  }
  const here: LocalRecord[] = []
  const there: LocalRecord[] = []
  for (let n = random.pick([1, 1, 2]); n > 0; n -= 1) {
    const family = createFamily(random, newId)
    const push = (side: LocalRecord[], items: readonly LocalRecord[]) =>
      side.push(...bringBack(items, random, newId))
    push(here, family)
    if (random.chance(0.7)) push(there, typeAgain(family, random, newId))
    // The same account before: the ids are the same.
    else if (random.chance(0.6)) {
      const first = family.find((one) => ruleIn(one) && !dateNamed(one))
      const rest = family.filter((one) => one !== first && random.chance(0.7))
      // Its first series too, or an equal one that another device typed.
      const record = random.chance(0.5) ? first?.record : newId()
      push(there, [...rest, ...(first && record ? [{ ...first, record }] : [])])
    }
    if (random.chance(0.4)) push(there, createFamily(random, newId))
  }
  if (random.chance(0.6)) here.push(plain())
  if (random.chance(0.6)) there.push(plain())
  // An event with the title and the time of a series, and no rule.
  const series = here.find(ruleIn)
  if (series && random.chance(0.4)) {
    const { repeat: _, partOf: __, ...fields } = series.fields
    there.push(item(EVENT, newId(), fields))
  }
  const tasks = here.filter(({ kind }) => kind === EVENT).map(taskOf)
  return { here: [...here, ...tasks], there: there.map(reorder) }
}

const PLACES = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz"

/** The task of an event says, after the joining, which event it became. */
const taskOf = ({ record }: LocalRecord, rank: number) =>
  item("task", `task-of-${record}`, {
    owner: { personalEvent: record },
    text: `Task of ${record}`,
    done: false,
    position: `a${PLACES[rank] ?? "z"}`,
  })

// --- What must be true --------------------------------------------------------

type Shown = { event: string; day: string | null; startsAt: number }

const toDated = ({ kind, record, fields }: Item): DatedEvent[] => {
  if (kind !== EVENT) return []
  const { startsAt, endsAt } = fields["time"] as {
    startsAt: string
    endsAt: string
  }
  return [
    {
      id: record,
      time: { startsAt: new Date(startsAt), endsAt: new Date(endsAt) },
      repeat: ruleIn({ kind, record, fields }),
      partOf: dateNamed({ kind, record, fields }),
    },
  ]
}

/** All the dates until the end of January, as the calendar shows them. */
export function listDates(items: readonly Item[]): readonly Shown[] {
  const marks = items.flatMap(({ kind, fields }) =>
    kind === "dateMark"
      ? [{ date: fields["date"] as DateOf, hidden: fields["hidden"] === true }]
      : [],
  )
  const range = {
    from: new Date("2026-10-01T00:00:00Z"),
    to: new Date("2027-02-01T00:00:00Z"),
  }
  const content = { events: items.flatMap(toDated), marks }
  return datesBetween(content, range, intlClock).map(
    ({ event, day, startsAt }) => ({
      event: event.id,
      day,
      startsAt: +startsAt,
    }),
  )
}

const toOrdered = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(toOrdered)
  if (typeof value !== "object" || value === null) return value
  const parts = Object.entries(value).toSorted(([a], [b]) => (a < b ? -1 : 1))
  return Object.fromEntries(parts.map(([name, one]) => [name, toOrdered(one)]))
}
const encode = (value: unknown) => JSON.stringify(toOrdered(value ?? null))

/** Title, hours, place and rule. */
const isAlike = (a: Item, b: Item) =>
  ["title", "time", "repeat"].every(
    (name) => encode(a.fields[name]) === encode(b.fields[name]),
  ) &&
  (a.fields["location"] ?? "") === (b.fields["location"] ?? "") &&
  hasNoOtherNote(a, b)
function hasNoOtherNote(a: Item, b: Item) {
  const [one, other] = [a, b].map(({ fields }) => fields["description"] ?? "")
  return one === "" || other === "" || one === other
}

const shiftOf = (one: Item) => ruleIn(one)?.shift ?? 0
const withoutShift = (one: Item) => ({
  ...one,
  fields: { ...one.fields, repeat: { ...ruleIn(one), shift: 0 } },
})

/** The series that begins each family: no other one there has as early a name. */
function listBeginnings(items: readonly Item[]): ReadonlyMap<string, Item> {
  const starts = items.filter(ruleIn).map((one) => ({ one, at: placeOf(one) }))
  return new Map(
    starts.flatMap(({ one, at }) => {
      if (!at) return []
      const isFirst = starts.every(
        (other) =>
          other.one === one ||
          other.at?.event !== at.event ||
          other.at.day > at.day,
      )
      return isFirst ? [[at.event, one] as const] : []
    }),
  )
}

/** Every family that a side knows, by its first series or by what names it. */
const familiesOf = (items: readonly Item[]) =>
  new Set(items.flatMap((one) => placeOf(one)?.event ?? []))

/** Two accounts that never had anything together. */
export function haveNoFamilyInCommon({ here, there }: FamilyPair): boolean {
  const theirs = familiesOf(there)
  return [...familiesOf(here)].every((family) => !theirs.has(family))
}

export type Found = {
  readonly met: number
  /** Those that met inside two families. */
  readonly metMembers: number
  /** Families where a series that came back met. */
  readonly back: number
  /** Families whose dates have other names in the account. */
  readonly moved: number
}

/** Returns the problems, and how many events met. */
export function judgeJoining(
  { here, there }: FamilyPair,
  after: readonly Item[],
): { problems: readonly string[]; found: Found } {
  const problems: string[] = []
  const demand = (isTrue: boolean, problem: string) => {
    if (!isTrue) problems.push(problem)
  }
  const [mine, theirs, now] = [here, there, after].map(
    (items) => new Map(items.map((one) => [keyOf(one), one])),
  ) as [Map<string, Item>, Map<string, Item>, Map<string, Item>]

  // Which event of the account each one became, or itself.
  const newIds = new Map(
    here
      .filter(({ kind }) => kind === EVENT)
      .map(({ record }) => {
        const task = now.get(`task/task-of-${record}`)
        return [record, (task && ownerOf(task)) ?? "its task is gone"] as const
      }),
  )
  const eventNow = (event: string) => newIds.get(event) ?? event
  const isNew = (side: ReadonlyMap<string, Item>, record: string) =>
    !side.has(`${EVENT}/${record}`)
  const [began, beganThere] = [listBeginnings(here), listBeginnings(there)]
  const [known, knownThere] = [familiesOf(here), familiesOf(there)]

  // What the account calls each family of the device whose beginning met.
  const families = new Map<string, NewName>()
  for (const [family, first] of began) {
    const is = newIds.get(first.record)
    const other = is === first.record ? null : theirs.get(`${EVENT}/${is}`)
    const event = other && placeOf(other)?.event
    if (other && event)
      families.set(family, { event, days: shiftOf(first) - shiftOf(other) })
  }
  const nameNow = ({ event, day }: DateOf): DateOf => {
    const now = families.get(event) ?? { event, days: 0 }
    return { event: now.event, day: plus(day, now.days) }
  }
  /** An item of the device under the names of the account. */
  const renameNow = (one: LocalRecord): LocalRecord => {
    const partOf = placeOf(one)
    const now = partOf && families.get(partOf.event)
    if (!now) return one
    // A first series that did not meet, in a family that did.
    const isNamed = one.kind !== EVENT || dateNamed(one)
    const named = isNamed ? one : { ...one, fields: { ...one.fields, partOf } }
    return rename(named, now)
  }

  const isBeginning = (one: Item, other: Item) => {
    const [family, otherFamily] = [placeOf(one)?.event, placeOf(other)?.event]
    return (
      family !== undefined &&
      otherFamily !== undefined &&
      began.get(family)?.record === one.record &&
      beganThere.get(otherFamily)?.record === other.record &&
      // A part of this family is on the other side already.
      !knownThere.has(family) &&
      !known.has(otherFamily)
    )
  }
  const canMeet = (one: LocalRecord, other: Item) => {
    // Moved to its days or typed on them, it is on the same ones.
    if (isBeginning(one, other))
      return isAlike(withoutShift(one), withoutShift(other))
    const [date, otherDate] = [placeOf(one), placeOf(other)]
    if (!date || !otherDate) return !date && !otherDate && isAlike(one, other)
    return (
      encode(nameNow(date)) === encode(otherDate) &&
      isAlike(renameNow(one), other)
    )
  }

  const taken = new Set(
    [...newIds].flatMap(([was, is]) => (was === is ? [] : is)),
  )
  const events = here.filter(({ kind }) => kind === EVENT)
  const count = { metMembers: 0, back: 0, moved: 0 }
  for (const one of events) {
    const is = newIds.get(one.record)
    if (is === one.record) {
      if (!isNew(theirs, one.record)) continue
      const missed = there.find(
        (other) =>
          other.kind === EVENT &&
          isNew(mine, other.record) &&
          !taken.has(other.record) &&
          canMeet(one, other),
      )
      demand(!missed, `${one.record} stays beside ${missed?.record}, its equal`)
      continue
    }
    const other = theirs.get(`${EVENT}/${is}`)
    demand(
      other !== undefined && isNew(mine, other.record) && canMeet(one, other),
      `${one.record} became ${is}, which is another event`,
    )
    if (!other || !placeOf(one)) continue
    if (!isBeginning(one, other)) {
      count.metMembers += 1
      continue
    }
    if (dateNamed(one) || dateNamed(other)) count.back += 1
    if (shiftOf(one) !== shiftOf(other)) count.moved += 1
  }
  const became = [...newIds].filter(([was, is]) => was !== is)
  demand(taken.size === became.length, "two events became the same one")

  // What the device had, under the names of the account, then what the account had.
  const expected = new Map<string, Item>()
  const allEvents = [...here, ...there].filter(({ kind }) => kind === EVENT)
  /** A hidden date whose family has no event on either side: its mark goes away. */
  const isLost = (one: Item) =>
    one.kind === "dateMark" &&
    one.fields["hidden"] === true &&
    !theirs.has(keyOf(one)) &&
    !allEvents.some(({ record }) => record === dateNamed(one)?.event) &&
    !familiesOf(allEvents).has(dateNamed(one)?.event ?? "")
  for (const one of here) {
    if (isLost(one)) continue
    const moved = renameNow(one)
    const record = one.kind === EVENT ? eventNow(one.record) : moved.record
    const owner = ownerOf(one)
    const { partOf, ...rest } = moved.fields
    // The one that met has the place of the one of the account.
    const isPlaced = partOf !== undefined && record === one.record
    const fields = owner
      ? { ...one.fields, owner: { personalEvent: eventNow(owner) } }
      : one.kind === EVENT
        ? { ...rest, ...(isPlaced && { partOf }) }
        : moved.fields
    expected.set(keyOf({ ...moved, record }), { ...moved, record, fields })
  }
  for (const [key, one] of theirs)
    expected.set(key, {
      ...one,
      fields: { ...expected.get(key)?.fields, ...one.fields },
    })
  for (const [key, one] of expected)
    demand(
      encode(now.get(key)?.fields) === encode(one.fields),
      `${key} is ${encode(now.get(key)?.fields)}, not ${encode(one.fields)}`,
    )
  for (const key of now.keys())
    demand(expected.has(key), `${key} is not from one of the two sides`)

  judgeDates({ here, there, after, eventNow, nameNow, demand })
  return { problems, found: { met: became.length, ...count } }
}

/** No date is lost or invented, by its name and its hour. */
function judgeDates({
  here,
  there,
  after,
  eventNow,
  nameNow,
  demand,
}: FamilyPair & {
  after: readonly Item[]
  eventNow: (event: string) => string
  nameNow: (date: DateOf) => DateOf
  demand: (isTrue: boolean, problem: string) => void
}) {
  const sides = [
    { items: here, toEvent: eventNow, toName: nameNow },
    {
      items: there,
      toEvent: (event: string) => event,
      toName: (date: DateOf) => date,
    },
  ]
  const now = listDates(after)
  const nameOf = ({ event, startsAt }: Shown) => `${event} at ${startsAt}`
  const shownNow = new Set(now.map(nameOf))
  const shownBefore = new Set<string>()
  const isSeries = new Set(after.filter(ruleIn).map(({ record }) => record))

  for (const [index, side] of sides.entries()) {
    const other = sides[1 - index]
    if (!other) continue
    const byId = new Map(side.items.map((one) => [one.record, one]))
    for (const date of listDates(side.items)) {
      const event = side.toEvent(date.event)
      const name = nameOf({ ...date, event })
      shownBefore.add(name)
      if (shownNow.has(name)) continue
      // Only what the other side did to this name takes the date of a series away.
      const own = byId.get(date.event)
      const place = own && placeOf(own)
      const isTaken = other.items.some((one) => {
        const theirs = placeOf(one)
        if (!place || !theirs || date.day === null) return false
        const { event: family, day: start } = side.toName(place)
        const { day } = side.toName({ event: place.event, day: date.day })
        const named = other.toName(theirs)
        if (named.event !== family) return false
        if (one.kind === "dateMark")
          return named.day === day && one.fields["hidden"] === true
        return ruleIn(one)
          ? named.day > start && named.day <= day
          : named.day === day
      })
      // Two values of one event: the one of the account stays.
      const isReplaced =
        index === 0 && there.some((one) => one.record === event)
      demand(isTaken || isReplaced, `${name}, ${date.day}, is lost`)
    }
  }
  // A date that one side removed and the other one put back is shown again.
  const putBack = new Set(
    there.flatMap((one) =>
      one.kind === "dateMark" && one.fields["hidden"] === false
        ? (dateNamed(one)?.day ?? [])
        : [],
    ),
  )
  for (const date of now) {
    const isPutBack = isSeries.has(date.event) && putBack.has(date.day ?? "")
    demand(
      shownBefore.has(nameOf(date)) || isPutBack,
      `${nameOf(date)}, ${date.day}, was shown nowhere`,
    )
  }
}

/** A date of a series that the student changed is not one more event on the sheet. */
export function countEvents(items: readonly Item[]): number {
  const events = items.filter(({ kind }) => kind === EVENT)
  const rules = new Set(events.filter(ruleIn).map(({ record }) => record))
  const inSeries = new Set(
    listDates(items).flatMap(({ event, day }) =>
      day !== null && !rules.has(event) ? [event] : [],
    ),
  )
  return events.length - inSeries.size
}

/** What only one of them holds: the device, and the account once it received everything. */
export function listUnlike({ after, sent }: Compared): readonly string[] {
  const encodeAll = (items: readonly (Item | AnyRecord)[]) =>
    items.map(({ kind, record, fields }) => encode([kind, record, fields]))
  const [here, there] = [encodeAll(after.records), encodeAll(sent.records)]
  return [
    ...here.filter((one) => !there.includes(one)),
    ...there.filter((one) => !here.includes(one)),
  ]
}
