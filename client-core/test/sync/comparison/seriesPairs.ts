import {
  datesBetween,
  type DateOf,
  type DatedEvent,
  intlClock,
  type Repeat,
} from "../../../src/events"
import type { AnyRecord, Fields, LocalRecord } from "../../../src/sync/contract"
import { getDerivedId } from "../../../src/sync/engine"
import { id } from "../examples/data"
import { type Compared, item } from "./helpers"
import { createRandom } from "./pairs"

// Families of repeating events on a device and in an account, at random: a rule, later
// series, changed dates, marks, notes and tasks. Then what must be true once the device
// has joined, from docs/projects/repeating-events/design.md. No code of the comparison is
// used here: which event became which one is read from where its task went.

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
  for (const day of days(0.12)) {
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

/** An item that names a family names this one instead. */
function rename(one: LocalRecord, event: string): LocalRecord {
  const date = dateNamed(one)
  if (!date) return one
  const named = { event, day: date.day }
  if (one.kind === "dateMark")
    return markOf(named, one.fields["hidden"] === true)
  return { ...one, fields: { ...one.fields, partOf: named } }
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
    const named = rename(one, event)
    return one.kind === EVENT ? { ...named, record: newId() } : named
  })
  if (isExact) return again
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
    .map((one) => rename(one, event))
  const keys = new Set(changed.map(keyOf))
  return [...changed, ...extra.filter((one) => !keys.has(keyOf(one)))]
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
    here.push(...family)
    if (random.chance(0.7)) there.push(...typeAgain(family, random, newId))
    // The same account before: the ids are the same.
    else if (random.chance(0.4)) {
      const first = family.find((one) => ruleIn(one) && !dateNamed(one))
      there.push(...family.filter((one) => one !== first && random.chance(0.7)))
      // Its first series too, or an equal one that another device typed.
      const record = random.chance(0.5) ? first?.record : newId()
      if (first && record) there.push({ ...first, record })
    }
    if (random.chance(0.4)) there.push(...createFamily(random, newId))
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
function listDates(items: readonly Item[]): readonly Shown[] {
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

export type Found = { readonly met: number; readonly metMembers: number }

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
  const familyNow = (family: string) => newIds.get(family) ?? family
  const isNew = (side: ReadonlyMap<string, Item>, record: string) =>
    !side.has(`${EVENT}/${record}`)
  const named = (items: readonly Item[]) =>
    new Set(items.flatMap((one) => dateNamed(one)?.event ?? []))
  const [namedHere, namedThere] = [named(here), named(there)]

  const canMeet = (one: Item, other: Item) => {
    if (!isAlike(one, other)) return false
    const [date, otherDate] = [dateNamed(one), dateNamed(other)]
    if (date && otherDate)
      return (
        familyNow(date.event) === otherDate.event && date.day === otherDate.day
      )
    if (date || otherDate) return false
    // A part of this family is on the other side already.
    const isPresent = namedThere.has(one.record) || namedHere.has(other.record)
    return !(ruleIn(one) && isPresent)
  }

  const taken = new Set(
    [...newIds].flatMap(([was, is]) => (was === is ? [] : is)),
  )
  const events = here.filter(({ kind }) => kind === EVENT)
  let metMembers = 0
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
    if (dateNamed(one)) metMembers += 1
  }
  const became = [...newIds].filter(([was, is]) => was !== is)
  demand(taken.size === became.length, "two events became the same one")

  // What the device had, under the names of the account, then what the account had.
  const expected = new Map<string, Item>()
  for (const one of here) {
    const date = dateNamed(one)
    const moved = date ? rename(one, familyNow(date.event)) : one
    const record = one.kind === EVENT ? familyNow(one.record) : moved.record
    const owner = ownerOf(one)
    const fields = owner
      ? { ...one.fields, owner: { personalEvent: familyNow(owner) } }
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

  judgeDates({ here, there, after, familyNow, demand })
  return { problems, found: { met: became.length, metMembers } }
}

/** No date is lost or invented, by its name and its hour. */
function judgeDates({
  here,
  there,
  after,
  familyNow,
  demand,
}: FamilyPair & {
  after: readonly Item[]
  familyNow: (event: string) => string
  demand: (isTrue: boolean, problem: string) => void
}) {
  const sides = [
    { items: here, others: there, toNow: familyNow, toFamily: familyNow },
    {
      items: there,
      others: here,
      toNow: (event: string) => event,
      toFamily: (family: string) => family,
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
      const event = side.toNow(date.event)
      const name = nameOf({ ...date, event })
      shownBefore.add(name)
      if (shownNow.has(name)) continue
      // Only what the other side did to this name takes the date of a series away.
      const own = byId.get(date.event)
      const family = side.toFamily((own && dateNamed(own)?.event) ?? date.event)
      const start = (own && dateNamed(own)?.day) ?? FIRST
      const day = date.day ?? ""
      const isTaken = other.items.some((one) => {
        const named = dateNamed(one)
        if (!named || other.toFamily(named.event) !== family) return false
        if (one.kind === "dateMark")
          return named.day === day && one.fields["hidden"] === true
        return ruleIn(one)
          ? named.day > start && named.day <= day
          : named.day === day
      })
      // Two values of one event: the one of the account stays.
      const isReplaced =
        index === 0 && there.some((one) => one.record === event)
      demand(isTaken || isReplaced, `${name}, ${day}, is lost`)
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
