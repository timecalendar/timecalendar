import type { DateOf, Day, Repeat } from "../../../src/events"
import type { Fields, LocalRecord } from "../../../src/sync/contract"

// What a student sees of the records of a device, read day by day. It is written apart
// from `datesBetween`, because the judge compares the two. It knows only what the
// simulated students do: rules in days and in weeks, on the clock of Paris, and never in
// the night where that clock changes.

const MINUTE = 60 * 1000
export const DAY = 24 * 60 * MINUTE

export const numberOf = (day: Day): number => Date.parse(day) / DAY
export const dayOf = (number: number): Day =>
  new Date(number * DAY).toISOString().slice(0, 10)
export const addDays = (day: Day, days: number): Day =>
  dayOf(numberOf(day) + days)

/** No simulated event is outside of these days. */
const [FIRST_DAY, LAST_DAY] = [numberOf("2026-08-01"), numberOf("2027-07-31")]

const isSummer = (at: number) =>
  at < Date.UTC(2026, 9, 25, 1) || at >= Date.UTC(2027, 2, 28, 1)

/** What the clock of Paris shows, as if it were UTC. */
export const wallAt = (at: number): number =>
  at + (isSummer(at) ? 120 : 60) * MINUTE
export const instantOf = (wall: number): number => {
  const at = wall - 120 * MINUTE
  return isSummer(at) ? at : wall - 60 * MINUTE
}
/** "2026-10-08" and "18:00". */
export const toInstant = (day: Day, hour: string): number =>
  instantOf(Date.parse(`${day}T${hour}:00Z`))

/** One date on the screen. */
export type ShownDate = {
  /** The event that holds it. */
  event: string
  /** The event has a rule, and this is one of its dates. */
  isRepeated: boolean
  /** The first series of its family, and the day in its name. Null for a plain event. */
  date: DateOf | null
  /** The series that it is a date of. None for an ordinary event. */
  series: readonly string[]
  startsAt: number
  endsAt: number
  fields: Fields
  /** The tasks that show on it, by id. */
  tasks: string[]
}

export type Calendar = {
  dates: ShownDate[]
  /** The series that show nothing. */
  silent: string[]
  /** The tasks that show nowhere, by id: their event is gone, or shows nothing. */
  unseen: string[]
}

/** The same for two devices, whichever event holds the date. */
export const keyOfDate = ({ event, date }: Pick<ShownDate, "event" | "date">) =>
  date ? `${date.event} ${date.day}` : event

/** 1 is Monday. */
export const weekdayOf = (number: number) => ((number + 3) % 7) + 1
const mondayOf = (number: number) => number - weekdayOf(number) + 1

export function gives(rule: Repeat, number: number): boolean {
  const from = numberOf(rule.from)
  if (number < from) return false
  if (rule.until !== null && number > numberOf(rule.until)) return false
  if (rule.unit === "day") return (number - from) % rule.every === 0
  if (rule.unit !== "week") throw new Error(`No student picks ${rule.unit}`)
  const weeks = (mondayOf(number) - mondayOf(from)) / 7
  const weekdays: readonly number[] = rule.weekdays ?? [weekdayOf(from)]
  return weeks % rule.every === 0 && weekdays.includes(weekdayOf(number))
}

export type Part = {
  record: string
  fields: Fields
  rule: Repeat
  family: string
  /** The name of its first date, and of the one where the next part begins. */
  start: Day
  end: Day | null
}

export const partOfIn = ({ partOf }: Fields) =>
  (partOf ?? null) as DateOf | null
export const timeIn = ({ time }: Fields) => {
  const { startsAt, endsAt } = time as { startsAt: string; endsAt: string }
  return { startsAt: Date.parse(startsAt), endsAt: Date.parse(endsAt) }
}
export const ownerIn = ({ owner }: Fields): string | null =>
  (owner as { personalEvent?: string } | null | undefined)?.personalEvent ??
  null

export function readParts(records: Iterable<LocalRecord>): Part[] {
  const parts = [...records].flatMap(({ kind, record, fields }): Part[] => {
    if (kind !== "personalEvent" || !fields.repeat) return []
    const rule = fields.repeat as Repeat
    const { event: family, day: start } = partOfIn(fields) ?? {
      event: record,
      day: addDays(rule.from, -rule.shift),
    }
    return [{ record, fields, rule, family, start, end: null }]
  })
  for (const part of parts)
    for (const { family, start } of parts)
      if (family === part.family && start > part.start)
        if (part.end === null || start < part.end) part.end = start
  return parts
}

/** Whether the rule of this part gives this name, hidden or not. */
export const hasName = ({ rule, start, end }: Part, name: Day) =>
  name >= start &&
  (end === null || name < end) &&
  gives(rule, numberOf(name) + rule.shift)

/** The names that the rule of this part gives, hidden or not. */
export function namesOf(part: Part): Day[] {
  const names: Day[] = []
  for (let number = FIRST_DAY; number <= LAST_DAY; number += 1) {
    const name = dayOf(number - part.rule.shift)
    if (hasName(part, name)) names.push(name)
  }
  return names
}

/** The day and the hours that a part gives to this name. */
export function timeOn(
  { fields, rule }: Pick<Part, "fields" | "rule">,
  name: Day,
) {
  const { startsAt, endsAt } = timeIn(fields)
  const midnight = Math.floor(wallAt(startsAt) / DAY) * DAY
  const at = (instant: number) =>
    instantOf((numberOf(name) + rule.shift) * DAY + wallAt(instant) - midnight)
  return { startsAt: at(startsAt), endsAt: at(endsAt) }
}

/** The first one on the screen: by its start, then by its name, then by its event. */
const isBefore = (a: ShownDate, b: ShownDate) => {
  if (a.startsAt !== b.startsAt) return a.startsAt < b.startsAt
  const [one, other] = [a.date?.day ?? "", b.date?.day ?? ""]
  return one === other ? a.event < b.event : one < other
}

export function readCalendar(records: Iterable<LocalRecord>): Calendar {
  const all = [...records]
  const events = all.filter(({ kind }) => kind === "personalEvent")
  const parts = readParts(events)
  const dates: ShownDate[] = []
  const free = new Set<string>()

  for (const { kind, fields } of all)
    if (kind === "dateMark" && fields.hidden === true)
      free.add(keyOfDate({ event: "", date: fields.date as DateOf }))
  for (const { record, fields } of events) {
    if (fields.repeat) continue
    const date = partOfIn(fields)
    if (date) free.add(keyOfDate({ event: "", date }))
    const givers = parts.filter(
      (part) => part.family === date?.event && hasName(part, date.day),
    )
    // Two parts that start on one day both give it, and nothing says which one it is of: it
    // is an ordinary event. Neither part shows a date of its own there.
    const isShared = givers.length > 1
    dates.push({
      event: record,
      isRepeated: false,
      date,
      series: isShared ? [] : givers.map((part) => part.record),
      ...timeIn(fields),
      fields,
      tasks: [],
    })
  }
  for (const part of parts) {
    const { record, fields, family } = part
    for (const day of namesOf(part)) {
      const date = { event: family, day }
      if (free.has(keyOfDate({ event: record, date }))) continue
      dates.push({
        event: record,
        isRepeated: true,
        date,
        series: [record],
        ...timeOn(part, date.day),
        fields,
        tasks: [],
      })
    }
  }

  const isSeries = new Set(parts.map(({ record }) => record))
  const holderOf = (event: string) =>
    dates
      .filter((one) =>
        isSeries.has(event) ? one.series.includes(event) : one.event === event,
      )
      .reduce<ShownDate | null>(
        (first, one) => (first && isBefore(first, one) ? first : one),
        null,
      )
  const unseen: string[] = []
  for (const { kind, record, fields } of all) {
    const owner = kind === "task" ? ownerIn(fields) : null
    if (owner === null) continue
    const holder = holderOf(owner)
    if (holder) holder.tasks.push(record)
    else unseen.push(record)
  }
  for (const { tasks } of dates) tasks.sort()
  return {
    dates: dates.sort((a, b) => (isBefore(a, b) ? -1 : 1)),
    silent: parts
      .map(({ record }) => record)
      .filter((record) => !dates.some(({ series }) => series.includes(record))),
    unseen,
  }
}

export const TEXTS = [
  "title",
  "color",
  "location",
  "description",
  "exam",
] as const
export type Read = "time" | (typeof TEXTS)[number]
export const READ: readonly Read[] = ["time", ...TEXTS]

const minuteOf = (at: number) => new Date(at).toISOString().slice(0, 16)
export const textOfTime = ({
  startsAt,
  endsAt,
}: Pick<ShownDate, "startsAt" | "endsAt">) =>
  `${minuteOf(startsAt)} ${minuteOf(endsAt)}`

/** What the student reads of a date, whichever event holds it. */
export const readDate = (
  date: Pick<ShownDate, "startsAt" | "endsAt" | "fields">,
): Record<Read, string> => {
  // An empty text and none read the same.
  const text = (name: (typeof TEXTS)[number]) =>
    JSON.stringify(date.fields[name] || null)
  return {
    time: textOfTime(date),
    title: text("title"),
    color: text("color"),
    location: text("location"),
    description: text("description"),
    exam: text("exam"),
  }
}
