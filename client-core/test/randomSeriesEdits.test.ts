import { describe, expect, it } from "vitest"
import {
  type EventFormValues,
  type EventTime,
  type OpenDate,
  planSeriesEdit,
  questionOfSeriesEdit,
  readRepeat,
  type RuleChange,
  type SeriesAnswer,
  type SeriesContent,
  type SeriesEdit,
  type SeriesEvent,
  type SeriesIds,
  type SeriesPlan,
  type SeriesQuestion,
  type SeriesScope,
  type SeriesWrite,
  type Weekday,
} from "../src/events"
import {
  calendarOf,
  clock,
  createIds,
  detailsOf,
  faultsBetween,
  isLoss,
  piecesOf,
  type Range,
  receive,
  receiveAll,
  type Row,
  textOf,
  wallOf,
} from "./seriesEdits"
import { createRandom, type Random } from "./sync/simulator/script"

// Random families and random edits, from fixed seeds: what must hold whatever the student
// does. The families are made by edits too, as they are in the hands of a student.

const RANGE: Range = {
  from: new Date("2025-06-01"),
  to: new Date("2027-06-01"),
}
const FAMILIES = 400
const EDITS = 4

const DAY_MS = 24 * 60 * 60 * 1000
const HOUR_MS = 60 * 60 * 1000
const ZONES = ["Europe/Paris", "America/New_York"]

type World = {
  random: Random
  ids: SeriesIds
  zone: string
  content: SeriesContent
  /** Two devices cut a series on the same day: see `hasTwins` in the examples. */
  hasTwins: boolean
  /** An id is never used again once it is deleted. */
  deleted: Set<string>
  /** For titles, places and tasks that show nowhere else. */
  count: number
}

/** The instant of a day and an hour on the clock of the rule. */
function instantOf(day: string, hour: string, zone: string): Date {
  const plain = Date.parse(`${day}T${hour}:00.000Z`)
  for (const hours of [-3, -2, -1, 0, 4, 5]) {
    const date = new Date(plain + hours * HOUR_MS)
    if (wallOf(date, zone).join() === [day, hour].join()) return date
  }
  // The clocks skip it.
  return new Date(plain + (zone === "Europe/Paris" ? -1 : 5) * HOUR_MS)
}

const dayAfter = (day: string, days: number) =>
  new Date(Date.parse(day) + days * DAY_MS).toISOString().slice(0, 10)

/** Usual hours, a night, a morning and the hour before midnight. */
const HOURS = [
  ["18:30", 1.5],
  ["10:00", 2],
  ["22:00", 4.5],
  ["23:30", 0.25],
  ["00:15", 1],
] as const

const timeOf = (
  day: string,
  [hour, length]: (typeof HOURS)[number],
  zone: string,
) => {
  const startsAt = instantOf(day, hour, zone)
  return {
    startsAt,
    endsAt: new Date(startsAt.getTime() + length * HOUR_MS),
  }
}

const weekdayOf = (day: string) =>
  (((new Date(day).getUTCDay() + 6) % 7) + 1) as Weekday

const pickWeekdays = (random: Random): Weekday[] =>
  ([1, 2, 3, 4, 5, 6, 7] as const).filter(() => random.isTrue(0.3))

/** From one to a dozen dates, over a change of hour more often than not. */
function drawWorld(random: Random): World {
  const zone = random.pick(ZONES)
  const start = random.pick([
    "2026-02-28",
    "2026-03-14",
    "2026-10-08",
    "2026-10-15",
    "2026-10-31",
    "2026-04-30",
  ])
  const from = dayAfter(start, random.upTo(6))
  const unit = random.pick(["day", "week", "week", "week", "month"] as const)
  const weekday = weekdayOf(from)
  const picked = ([1, 2, 3, 4, 5, 6, 7] as const).filter(
    (day) => day === weekday || random.isTrue(0.3),
  )
  const weekdays =
    unit === "week" && picked.length > 1 && random.isTrue(0.4) ? picked : null
  const length = { day: 12, week: 80, month: 300 }[unit]
  const event: SeriesEvent = {
    id: "series",
    title: "Basket",
    color: "#E91E63",
    time: timeOf(from, random.pick(HOURS), zone),
    location: "Gymnase",
    description: null,
    exam: null,
    repeat: {
      from,
      shift: 0,
      every: random.isTrue(0.8) ? 1 : 2,
      unit,
      weekdays,
      until: random.isTrue(0.9) ? dayAfter(from, random.upTo(length)) : null,
      zone,
    },
    partOf: null,
  }
  const tasks = random.isTrue(0.3)
    ? [
        {
          id: "shoes",
          owner: { personalEvent: event.id },
          text: "Chaussures",
          done: false,
          position: "V",
        },
      ]
    : []
  return {
    random,
    ids: createIds(),
    zone,
    content: { events: [event], marks: [], tasks },
    hasTwins: false,
    deleted: new Set(),
    count: 0,
  }
}

/** What the student types in the form. */
type Change = {
  do: "change"
  texts?: Partial<Omit<EventFormValues, "startsAt" | "endsAt">>
  time?: { before: EventTime; after: EventTime } | undefined
  repeat?: RuleChange | null
}
type Typed = Change | Exclude<SeriesEdit, { do: "change" }>

type Input = {
  row: Row
  open: OpenDate
  edit: Typed
  /** The date that the form showed when it opened. */
  shown: Row["date"]
  question: SeriesQuestion
  answer: SeriesAnswer
}

function editOf(typed: Typed, { event, startsAt, endsAt }: Row["date"]) {
  if (typed.do !== "change") return typed
  const { texts, time, repeat } = typed
  const { title, color, location, description } = event
  const opened: EventFormValues = {
    title,
    color,
    location: location ?? "",
    description: description ?? "",
    startsAt,
    endsAt,
  }
  const saved = { ...opened, ...texts, ...time?.after }
  const edit: SeriesEdit = { do: "change", form: { opened, saved } }
  return repeat === undefined ? edit : { ...edit, repeat }
}

const scopesOf = (question: SeriesQuestion): SeriesScope[] =>
  question.ask === "choose" ? question.answers : [question]

function drawTexts(world: World): NonNullable<Change["texts"]> {
  world.count += 1
  const { count, random } = world
  return random.pick([
    { title: `Title ${count}` },
    { title: `Title ${count}` },
    { location: `Place ${count}` },
    { location: `Place ${count}` },
    { description: `Notes ${count}`, color: `#${100_000 + count}` },
  ])
}

function drawTime({ random, zone }: World, { date }: Row) {
  const { startsAt, endsAt } = date
  const before = { startsAt, endsAt }
  const [day, hour] = wallOf(startsAt, zone)
  if (hour.startsWith("02:") || hour.startsWith("03:")) return undefined
  const length = (endsAt.getTime() - startsAt.getTime()) / HOUR_MS
  const hours = random.isTrue()
    ? random.pick(HOURS)
    : ([hour, length] as unknown as (typeof HOURS)[number])
  const days = random.isTrue(0.6) ? random.upTo(12) - 6 : 0
  return { before, after: timeOf(dayAfter(day, days), hours, zone) }
}

function drawRule({ random }: World, { date }: Row): RuleChange {
  const change: RuleChange = {}
  const day = date.startsAt.toISOString().slice(0, 10)
  if (random.isTrue(0.5))
    change.until = random.isTrue(0.8)
      ? dayAfter(day, random.upTo(60) - 10)
      : null
  if (random.isTrue(0.3)) change.every = 1 + random.upTo(2)
  if (random.isTrue(0.2)) change.unit = random.pick(["day", "week", "month"])
  if (random.isTrue(0.4)) {
    const weekdays = pickWeekdays(random)
    if (weekdays.length > 0) return { ...change, unit: "week", weekdays }
  }
  return change
}

/** The form moves its day to the first picked one, when the picked days leave it out. */
function withPickedDay(
  { zone }: World,
  { date }: Row,
  { time, repeat }: Pick<Change, "time" | "repeat">,
): Pick<Change, "time"> {
  const { startsAt, endsAt } = date
  const before = { startsAt, endsAt }
  const shown = time?.after ?? before
  const [day, hour] = wallOf(shown.startsAt, zone)
  const [endDay, endHour] = wallOf(shown.endsAt, zone)
  const picked = [0, 1, 2, 3, 4, 5, 6].find((days) =>
    repeat?.weekdays?.includes(weekdayOf(dayAfter(day, days))),
  )
  if (!picked) return time ? { time } : {}
  const after = {
    startsAt: instantOf(dayAfter(day, picked), hour, zone),
    endsAt: instantOf(dayAfter(endDay, picked), endHour, zone),
  }
  return { time: { before, after } }
}

function drawEdit(world: World, row: Row): Typed {
  const { random, zone } = world
  if (random.isTrue(0.25)) return { do: "delete" }
  if (random.isTrue(0.15))
    return random.isTrue() ? { do: "own" } : { do: "own", exam: "yes" }
  const edit: Change = { do: "change" }
  const kind = random.upTo(9)
  if (kind <= 4 || kind === 9) edit.texts = drawTexts(world)
  const time = kind >= 3 && kind <= 7 ? drawTime(world, row) : undefined
  if (time) edit.time = time
  if (row.date.event.repeat || row.date.day !== null) {
    if (kind === 7 || kind === 8) edit.repeat = drawRule(world, row)
    if (kind === 9) edit.repeat = null
    // Now and then, the student moves it again to a day that is not picked.
    if (random.isTrue(0.8)) Object.assign(edit, withPickedDay(world, row, edit))
  } else if (kind === 8) {
    edit.repeat = { unit: "week", zone, ...drawRule(world, row) }
    Object.assign(edit, withPickedDay(world, row, edit))
  }
  return edit
}

/** An edit of one date on screen, with an answer that is offered. */
function drawInput(world: World): Input | null {
  const { content, random } = world
  const rows = calendarOf(content, RANGE)
  if (rows.length === 0) return null
  const row = random.pick(random.isTrue(0.3) ? rows.slice(0, 3) : rows)
  const open = { event: row.date.event.id, day: row.date.day }
  const edit = drawEdit(world, row)
  const shown = row.date
  const question = questionOfSeriesEdit({
    content,
    open,
    edit: editOf(edit, shown),
    clock,
  })
  if (!question) return null
  const { answer } = random.pick(scopesOf(question))
  return { row, open, edit, shown, question, answer }
}

const planOf = (
  { ids }: World,
  content: SeriesContent,
  { open, edit, shown, answer }: Omit<Input, "row" | "question">,
) => {
  const input = { content, open, edit: editOf(edit, shown), clock }
  const question = questionOfSeriesEdit(input)
  return question && planSeriesEdit({ ...input, question, answer, ids })
}

// What a date belongs to, read again from what is stored.

type Name = { event?: string; day?: string }
type Rule = { from: string; shift: number; zone: string }
const partOf = (event: SeriesEvent) => event.partOf as Name | null
const familyOf = (event: SeriesEvent) => partOf(event)?.event ?? event.id
const startOf = (event: SeriesEvent) => {
  const { from, shift } = event.repeat as Rule
  return partOf(event)?.day ?? dayAfter(from, -shift)
}

/** The series of the open date. Null when this date is an ordinary event. */
function seriesOf(content: SeriesContent, { date }: Row): SeriesEvent | null {
  const { event, day } = date
  if (day === null) return null
  if (event.repeat) return event
  // Of two that start on the same day, the first by its id.
  const [first] = allGivenFor(content, event).sort((x, y) =>
    x.event.id < y.event.id ? -1 : 1,
  )
  return first?.event ?? null
}

const isInFamily = (family: string) => (row: Row) =>
  row.date.day !== null && familyOf(row.date.event) === family

/** Its date can move out of the range. */
const isNearEnd = ({ date }: Row) =>
  (date.day ??
    partOf(date.event)?.day ??
    date.startsAt.toISOString().slice(0, 10)) > "2027-04-30"

const linesIn = (rows: readonly Row[], read = textOf) => rows.map(read).sort()

/** What `rows` has and `others` does not, as many times. */
function without(rows: readonly string[], others: readonly string[]) {
  const left = [...others]
  return rows.filter((row) => {
    const at = left.indexOf(row)
    if (at >= 0) left.splice(at, 1)
    return at < 0
  })
}

const isSameTime = (a: EventTime, b: EventTime) =>
  a.startsAt.getTime() === b.startsAt.getTime() &&
  a.endsAt.getTime() === b.endsAt.getTime()

type Edited = Input & {
  world: World
  content: SeriesContent
  plan: SeriesPlan
  after: SeriesContent
  before: { rows: Row[]; series: SeriesEvent | null }
  rows: Row[]
}

/** The dates that the edit must not touch show exactly as before. */
function checkOthers(edited: Edited) {
  const { content, before, rows, row, answer, plan, world } = edited
  const { series } = before
  // Of two dates of the same name, the one that is left takes the tasks of the series.
  const linesOf = (all: readonly Row[]) =>
    linesIn(world.hasTwins ? all.map(({ date }) => ({ date, tasks: [] })) : all)
  const { day } = row.date
  const own = (one: Row) => one.date.event.id === plan.event
  if (!series || !day || answer === "this") {
    // A series that begins shows more dates than the one that was open.
    const others = before.rows.filter((one) => one !== row)
    const isLeft = (one: Row) =>
      !own(one) || (one.date.event === row.date.event && one.date.day !== day)
    return without(linesOf(others), linesOf(rows.filter(isLeft)))
      .concat(
        plan.event === series?.id
          ? []
          : without(linesOf(rows.filter((one) => !own(one))), linesOf(others)),
      )
      .map((line) => `another date changed: ${line}`)
  }
  const family = familyOf(series)
  const next = content.events
    .filter((event) => event.repeat && familyOf(event) === family)
    .map(startOf)
    .filter((start) => start > startOf(series))
    .sort()[0]
  // Before a first series, there is nothing to touch: picked days can make it start sooner.
  const first = answer === "following" ? day : (partOf(series)?.day ?? "")
  const isLeft = (one: Row) =>
    isInFamily(family)(one) &&
    ((one.date.day ?? "") < first ||
      (next !== undefined && (one.date.day ?? "") >= next))
  const old = linesOf(before.rows.filter(isLeft))
  const now = linesOf(rows.filter((one) => isLeft(one)))
  return [...without(old, now), ...without(now, old)].map(
    (line) => `an earlier date or another part changed: ${line}`,
  )
}

/** What the series, or two of them, give for the name of a changed date. */
const allGivenFor = (content: SeriesContent, event: SeriesEvent) => {
  const name = partOf(event)
  const isName = (one: Name) =>
    one.event === name?.event && one.day === name?.day
  const bare = {
    events: content.events.filter(
      (one) => one !== event && (one.repeat || !isName(partOf(one) ?? {})),
    ),
    marks: content.marks.filter(({ date }) => !isName(date)),
    tasks: [],
  }
  return calendarOf(bare, RANGE).flatMap(({ date }) =>
    date.day === name?.day && familyOf(date.event) === name?.event
      ? [date]
      : [],
  )
}

const givenFor = (content: SeriesContent, event: SeriesEvent) =>
  allGivenFor(content, event)[0]

/** What the student typed for a date stays, unless it is deleted. */
function checkTyped({ content, after, edit, plan, row }: Edited) {
  const faults: string[] = []
  const deleted = new Set(
    plan.writes.flatMap(({ do: action, record }) =>
      action === "delete" ? [record] : [],
    ),
  )
  for (const event of content.events) {
    if (event.repeat) continue
    const now = after.events.find(({ id }) => id === event.id)
    if (edit.do !== "delete" && deleted.has(event.id))
      faults.push(`${event.id} was deleted by a change`)
    if (!now || event.id === row.date.event.id) continue
    const given = partOf(event) ? allGivenFor(content, event) : []
    for (const name of ["title", "location"] as const)
      if (
        given.every((date) => event[name] !== date.event[name]) &&
        now[name] !== event[name]
      )
        faults.push(`${event.id} lost its ${name}`)
    if (
      !given.some((date) => isSameTime(date, event.time)) &&
      !isSameTime(now.time, event.time)
    )
      faults.push(`${event.id} lost its hour`)
  }
  if (edit.do !== "delete")
    for (const { id, text } of content.tasks)
      if (!after.tasks.some((task) => task.id === id))
        faults.push(`${text} was deleted by a change`)
  return faults
}

/** What the open date shows after a change is what was typed. */
function checkOpen({
  edit,
  shown: form,
  plan,
  rows,
  row,
  answer,
  before,
}: Pick<
  Edited,
  "edit" | "shown" | "plan" | "rows" | "row" | "answer" | "before"
>) {
  const ids = [plan.event, before.series && familyOf(before.series)]
  const isLeft = ({ date }: Row) =>
    date.event.id === plan.event || ids.includes(familyOf(date.event))
  if (
    edit.do !== "delete" &&
    row.date.startsAt < RANGE.to &&
    !rows.some(isLeft)
  )
    return ["nothing shows after a change"]
  if (edit.do !== "change") return []
  const { startsAt, endsAt } = edit.time?.after ?? form
  if (startsAt >= RANGE.to) return []
  const shown = rows.filter(({ date }) =>
    isSameTime(date, { startsAt, endsAt }),
  )
  const { event } = row.date
  const wanted = { ...event, ...edit.texts }
  const isTyped = ({ date }: Row) =>
    (["title", "location", "description", "color"] as const).every(
      (name) => date.event[name] === wanted[name],
    )
  const isNamed = ({ date }: Row) =>
    date.event.id === plan.event &&
    (answer !== "this" || !row.date.day || date.day === row.date.day)
  // With a rule, the day of the form can be another date of the series.
  return shown.some((one) => isTyped(one) && isNamed(one))
    ? []
    : ["the open date is not what was typed"]
}

/** Texts, days and hours go to each date that still had those of the series. */
function checkFollowing(edited: Edited) {
  const { edit, answer, before, rows, row, content, world } = edited
  const { series } = before
  const { day } = row.date
  if (edit.do !== "change" || edit.repeat !== undefined) return []
  if (!series || !day || answer === "this" || world.hasTwins) return []
  const family = familyOf(series)
  const scope = before.rows.filter(({ date }) => {
    const own = seriesOf(content, { date, tasks: [] })
    return (
      own === series &&
      date.day !== null &&
      (answer === "all" || date.day >= day)
    )
  })
  const { zone } = world
  const { before: old, after: typed } = edit.time ?? {}
  const [oldDay, oldHour] = old ? wallOf(old.startsAt, zone) : ["", ""]
  const [newDay, newHour] = typed ? wallOf(typed.startsAt, zone) : ["", ""]
  const days = typed ? (Date.parse(newDay) - Date.parse(oldDay)) / DAY_MS : 0
  // February has no 29th: a monthly date moved from the 28th shows nothing there.
  const { unit, shift } = series.repeat as { unit: string; shift: number }
  const isInShortMonth = (name: string) => {
    const [was, is] = [dayAfter(name, shift), dayAfter(name, shift + days)]
    return unit === "month" && was.slice(0, 7) !== is.slice(0, 7)
  }
  return scope.flatMap(({ date }) => {
    const now = rows.find(
      (one) => isInFamily(family)(one) && one.date.day === date.day,
    )
    if (!now)
      return isNearEnd({ date, tasks: [] }) || isInShortMonth(date.day ?? "")
        ? []
        : [`${date.day} is gone`]
    const given = date.event === series ? date : givenFor(content, date.event)
    const isOpen = date.event.id === row.date.event.id && date.day === day
    const expect_ = { title: date.event.title, location: date.event.location }
    for (const name of ["title", "location"] as const) {
      const text = edit.texts?.[name]
      if (text !== undefined && (isOpen || date.event[name] === series[name]))
        expect_[name] = text ?? ""
    }
    const [wasDay, wasHour] = wallOf(date.startsAt, zone)
    const isMoved = isOpen || (given && isSameTime(given, date))
    const wall = isMoved
      ? [dayAfter(wasDay, days), newHour === oldHour ? wasHour : newHour]
      : [wasDay, wasHour]
    const { event, startsAt } = now.date
    const found = [event.title, event.location, ...wallOf(startsAt, zone)]
    const wanted = [expect_.title, expect_.location, ...wall]
    return found.join() === wanted.join()
      ? []
      : [`${date.day}: ${found.join()} and not ${wanted.join()}`]
  })
}

/** A date that is deleted, or that "Jamais" ends, shows no more. */
function checkDeleted({ edit, answer, before, rows, row, plan }: Edited) {
  const { series } = before
  const { day } = row.date
  const isEnd = edit.do === "change" && edit.repeat === null
  if (edit.do !== "delete" && !isEnd) return []
  if (!series || !day) return []
  if (answer === "this")
    return rows.some(
      ({ date }) => date.day === day && date.event.id === row.date.event.id,
    )
      ? ["the deleted date shows"]
      : []
  return rows
    .filter(
      ({ date }) =>
        date.event.id === series.id &&
        date.event.id !== plan.event &&
        date.day !== null &&
        (answer === "all" || date.day >= day),
    )
    .map((one) => `a deleted date shows: ${textOf(one)}`)
}

/** Every event that names a date says its rule too, and a changed date has none. */
const checkCreated = ({ plan, content }: Edited) =>
  [...plan.writes, ...plan.undo].flatMap((write) => {
    if (write.kind !== "personalEvent" || write.do === "delete") return []
    const { fields } = write
    if (write.do === "create")
      return "partOf" in fields &&
        "repeat" in fields &&
        (write.by === "student" || fields.repeat === null)
        ? []
        : [`${write.record} does not say its rule`]
    const before = content.events.find(({ id }) => id === write.record)
    const isOld = before && !before.repeat && before.partOf === undefined
    return fields.repeat && isOld && !("partOf" in fields)
      ? [`${write.record} repeats and does not say its family`]
      : []
  })

/** The rules that every device can read. */
const checkRules = ({ plan }: Edited) =>
  [...plan.writes, ...plan.undo].flatMap((write) =>
    write.kind === "personalEvent" &&
    write.do !== "delete" &&
    write.fields.repeat &&
    !readRepeat(write.fields.repeat, () => ({}))
      ? [`${write.record} has a rule that nobody reads`]
      : [],
  )

function checkMessages({
  world,
  content,
  edit,
  plan,
  rows,
  before,
  after,
}: Edited) {
  const { zone, hasTwins } = world
  // The hour can come before the rule, which may then leave out every date that takes it.
  const time = edit.do === "change" && edit.time
  const typedHour = time && wallOf(time.after.startsAt, zone)[1]
  // The dates of the other one can come with the next record.
  const missing = hasTwins ? Number.POSITIVE_INFINITY : 0
  const faultsOf = (
    [old, now, next]: [Row[], Row[], Row[]],
    most: number,
  ): string[] => {
    const [first = [], second = [], third = []] = [old, now, next].map((all) =>
      all.filter((one) => !isNearEnd(one)),
    )
    return faultsBetween(
      { before: first, now: second, after: third },
      { zone, missing: most },
    )
  }
  const inBetween = (
    start: SeriesContent,
    writes: SeriesWrite[],
    [old, next]: [Row[], Row[]],
  ) => {
    let present = start
    return piecesOf(writes).flatMap((piece, rank) => {
      present = receive(present, piece)
      const now = calendarOf(present, RANGE)
      return faultsOf([old, now, next], missing).map(
        (fault) => `after ${rank + 1} of ${writes.length}: ${fault}`,
      )
    })
  }
  const faults = inBetween(content, plan.writes, [before.rows, rows])
  faults.push(
    ...inBetween(after, plan.undo, [rows, before.rows]).map(
      (one) => `undo, ${one}`,
    ),
  )
  for (const write of plan.writes) {
    if (write.do !== "create") continue
    const refused = new Set([write.record])
    const now = calendarOf(
      receiveAll(content, plan.writes, refused),
      RANGE,
      refused,
    )
    const isDate = write.kind === "personalEvent" && !write.fields.repeat
    faults.push(
      ...faultsOf([before.rows, now, rows], isDate && !hasTwins ? 1 : missing)
        .filter((fault) => isLoss(write, fault))
        .map((fault) => `without ${write.record}: ${fault}`),
    )
  }
  return faults.filter(
    (fault) => !fault.endsWith(`nothing starts at ${typedHour}`),
  )
}

/** An undo gives the calendar from before, which follows the next edit as before. */
function checkUndo({ world, content, plan, before }: Edited) {
  const undone = receiveAll(content, [...plan.writes, ...plan.undo])
  const rows = calendarOf(undone, RANGE)
  // Two dates of the same name can both be the first one, which shows the tasks.
  const read = (all: Row[]) =>
    linesIn(
      world.hasTwins ? all.map(({ date }) => ({ date, tasks: [] })) : all,
      detailsOf,
    )
  const [now, wanted] = [read(rows), read(before.rows)]
  if (now.join("\n") !== wanted.join("\n"))
    return [
      "an undo gives another calendar",
      ...without(wanted, now).map((line) => `without ${line}`),
      ...without(now, wanted).map((line) => `with ${line}`),
    ]
  const later = (from: SeriesContent, all: Row[], text: string) => {
    const row = all.find((one) => detailsOf(one) === text)
    if (!row) return null
    const open = { event: row.date.event.id, day: row.date.day }
    const edit = { do: "change", texts: { title: "Later" } } as const
    const shown = row.date
    const next = planOf(world, from, { open, edit, shown, answer: "all" })
    return next && linesIn(calendarOf(receiveAll(from, next.writes), RANGE))
  }
  const text = world.random.pick(wanted)
  // Of two dates that read the same, or of one that two series hold, nothing says which.
  if (world.hasTwins || without(wanted, [text]).includes(text)) return []
  return later(content, before.rows, text)?.join("\n") ===
    later(undone, rows, text)?.join("\n")
    ? []
    : ["an undone edit does not follow the next one"]
}

/** After a new repetition, a date with notes or a task of its own shows as one without. */
function checkOwnDate(edited: Edited) {
  const { world, content, edit, open, shown, answer, before, rows, row } =
    edited
  if (edit.do !== "change" || !edit.repeat || !before.series) return []
  // A date of its own belongs to both parts that start on the same day, and not to one.
  if (world.hasTwins) return []
  if (answer === "this" || row.date.event !== before.series) return []
  const own = planOf(world, content, {
    open,
    edit: { do: "own" },
    shown,
    answer: "this",
  })
  if (!own || own.event === null) return ["a date cannot be one of its own"]
  const owned = receiveAll(content, own.writes)
  const plan = planOf(world, owned, {
    open: { event: own.event, day: open.day },
    edit,
    shown,
    answer,
  })
  if (!plan) return ["a date of its own cannot take this repetition"]
  const now = linesIn(calendarOf(receiveAll(owned, plan.writes), RANGE))
  const wanted = linesIn(rows)
  return [
    ...without(wanted, now).map((line) => `with notes, without ${line}`),
    ...without(now, wanted).map((line) => `with notes, with ${line}`),
  ]
}

/** The same dates and names once a series is moved by some days, then back. */
function checkReturn({ world, content, before, row }: Edited) {
  // A date that two series hold can have the time of one and not of the other.
  if (!before.series || world.hasTwins) return []
  const { date } = row
  const days = 1 + world.random.upTo(5)
  const [day, hour] = wallOf(date.startsAt, world.zone)
  // The form keeps the length.
  const length = date.endsAt.getTime() - date.startsAt.getTime()
  const move = (by: number) => {
    const startsAt = instantOf(dayAfter(day, by), hour, world.zone)
    return { startsAt, endsAt: new Date(startsAt.getTime() + length) }
  }
  const there = { before: move(0), after: move(days) }
  if (!isSameTime(there.before, date)) return []
  // A night that lasts as long ends at another hour when the clocks change: it stays apart.
  const [end, movedEnd] = [there.before, there.after].map(
    ({ endsAt }) => wallOf(endsAt, world.zone)[1],
  )
  if (end !== movedEnd) return []
  const open = { event: date.event.id, day: date.day }
  const go = planOf(world, content, {
    open,
    edit: { do: "change", time: there },
    shown: date,
    answer: "all",
  })
  if (!go || go.event === null) return []
  const away = receiveAll(content, go.writes)
  // A date that the student moved by the same days now has the time of the series, and
  // nothing stored says that it was typed.
  const followingIn = (from: SeriesContent) =>
    from.events.flatMap((event) =>
      partOf(event) &&
      !event.repeat &&
      allGivenFor(from, event).some((given) => isSameTime(given, event.time))
        ? [event.id]
        : [],
    )
  const following = followingIn(content)
  if (followingIn(away).some((id) => !following.includes(id))) return []
  const back = planOf(world, away, {
    open: { event: go.event, day: date.day },
    edit: { do: "change", time: { before: there.after, after: there.before } },
    shown: { ...date, ...there.after },
    answer: "all",
  })
  if (!back) return ["a moved series cannot be moved back"]
  const rows = calendarOf(receiveAll(away, back.writes), RANGE)
  const [now, wanted] = [linesIn(rows), linesIn(before.rows)]
  const faults = [
    ...without(wanted, now).map((line) => `without ${line}`),
    ...without(now, wanted).map((line) => `with ${line}`),
    ...[...go.writes, ...back.writes].flatMap(({ kind, record }) =>
      kind === "dateMark" ? [`it wrote ${record}`] : [],
    ),
  ]
  return faults.map((fault) => `moved by ${days} days and back: ${fault}`)
}

/** The question says how many dates an answer is about, and how many tasks it deletes. */
function checkScope(edited: Edited) {
  const { world, content, question, answer, plan, before, row, edit } = edited
  const scope = scopesOf(question).find((one) => one.answer === answer)
  const deleted = plan.writes.reduce((count, write) => {
    if (write.do !== "delete") return count
    return count + (write.kind === "task" ? 1 : write.tasks.length)
  }, 0)
  const faults =
    scope?.tasks === deleted
      ? []
      : [`${deleted} tasks are deleted, and not ${scope?.tasks}`]
  const { series, rows } = before
  const end = (series?.repeat as { until: string | null } | null)?.until
  if (scope?.dates === null || world.hasTwins || (end && end > "2027-04-30"))
    return faults
  const { day } = row.date
  const count = rows.filter(
    ({ date }) =>
      series &&
      seriesOf(content, { date, tasks: [] }) === series &&
      (answer === "all" || (date.day ?? "") >= (day ?? "")),
  ).length
  const dates = answer === "this" ? 1 : count
  if (scope?.dates !== dates)
    faults.push(`it is about ${dates} dates, and not ${scope?.dates}`)
  const gone = rows.length - edited.rows.length
  if (edit.do === "delete" && gone !== dates)
    faults.push(`${gone} dates are gone, and not ${dates}`)
  return faults
}

/** No event, mark or task takes the id of a deleted one. */
function checkIds({ world, plan }: Edited) {
  const deleted = new Set(world.deleted)
  return [...plan.writes, ...plan.undo].flatMap(({ do: action, record }) => {
    if (action === "delete") deleted.add(record)
    return action === "create" && deleted.has(record)
      ? [`${record} comes back`]
      : []
  })
}

/** The same save, when a change from elsewhere came while the form was open. */
function checkElsewhere(edited: Edited) {
  const { world, content, edit, open, shown, before } = edited
  // Of two dates of the same name, nothing says which one the form showed.
  if (edit.do !== "change" || world.hasTwins) return []
  const other = drawInput(world)
  const sent = other && planOf(world, content, other)
  if (!sent) return []
  const present = receiveAll(content, sent.writes)
  const old = calendarOf(present, RANGE)
  const family = before.series && familyOf(before.series)
  const isOpen = ({ date }: Row) =>
    (date.event.id === open.event && date.day === open.day) ||
    (family !== null &&
      !date.event.repeat &&
      isInFamily(family)({ date, tasks: [] }) &&
      date.day === open.day)
  const row = old.find(isOpen)
  const question = questionOfSeriesEdit({
    content: present,
    open,
    edit: editOf(edit, shown),
    clock,
  })
  if (!row || !question) return []
  const { answer } = world.random.pick(scopesOf(question))
  const save = (date: Row["date"]) => {
    const plan = planOf(world, present, { open, edit, shown: date, answer })
    if (!plan) return null
    const rows = calendarOf(receiveAll(present, plan.writes), RANGE)
    return { plan, rows }
  }
  const saved = save(shown)
  if (!saved) return ["elsewhere: an answer was offered and writes nothing"]
  const isTyped = edit.time && !isSameTime(edit.time.before, edit.time.after)
  const isAlone = row.date.day === null && !edit.repeat
  const faults = checkOpen({
    ...saved,
    edit: isTyped ? edit : { ...edit, time: undefined },
    // An event that shows once only gets what was typed.
    shown: isAlone ? row.date : shown,
    row,
    answer,
    before: { rows: old, series: seriesOf(present, row) },
  })
  // Only what was typed goes to the other dates.
  if (!edit.time && edit.repeat === undefined) {
    const others = (rows: Row[]) =>
      linesIn(
        rows.filter(
          (one) =>
            one.date.day !== open.day &&
            (one.date.event.repeat || one.date.event.id !== saved.plan.event),
        ),
      )
    const fresh = save(row.date)
    if (fresh && others(fresh.rows).join() !== others(saved.rows).join())
      faults.push("another date took what nobody typed")
  }
  return faults.map(
    (fault) =>
      `after ${other.answer} ${JSON.stringify(other.edit)} elsewhere, ${answer}: ${fault}`,
  )
}

const CHECKS = [
  checkOthers,
  checkTyped,
  checkOpen,
  checkFollowing,
  checkDeleted,
  checkCreated,
  checkRules,
  checkMessages,
  checkUndo,
  checkOwnDate,
  checkReturn,
  checkScope,
  checkIds,
  checkElsewhere,
]

/** Two devices each cut the series on the same day, then both sync. */
function cutTwice(world: World) {
  const { content } = world
  const row = calendarOf(content, RANGE)[1]
  if (!row?.date.day || row.date.event.id !== "series") return
  const open = { event: "series", day: row.date.day }
  const plans = ["Device A", "Device B"].map((title) =>
    planOf(world, content, {
      open,
      edit: { do: "change", texts: { title } },
      shown: row.date,
      answer: "following",
    }),
  )
  world.content = receiveAll(
    content,
    plans.flatMap((plan) => plan?.writes ?? []),
  )
  world.hasTwins = true
}

/**
 * Now and then, the next edit is made where only the first records arrived. Not with two
 * parts of the same day: until the copy of the other one comes, its date can show early.
 */
function receiveSome(world: World, { writes }: SeriesPlan) {
  const pieces = piecesOf(writes)
  const isCut = !world.hasTwins && world.random.isTrue(0.15)
  const count = isCut ? world.random.upTo(pieces.length) : pieces.length
  const received = pieces.slice(0, count)
  world.content = receiveAll(world.content, received)
  for (const { do: action, record } of received)
    if (action === "delete") world.deleted.add(record)
}

/** Now and then, the date that was just edited gets a task. */
function addTask(world: World, event: string | null) {
  const { content } = world
  if (!content.events.some(({ id }) => id === event)) return
  if (!event || !world.random.isTrue(0.4)) return
  world.count += 1
  const { count } = world
  const task = {
    id: `task ${count}`,
    owner: { personalEvent: event },
    text: `Task ${count}`,
    done: world.random.isTrue(),
    position: "V",
  }
  world.content = { ...content, tasks: [...content.tasks, task] }
}

const played = { edits: 0, answers: new Map<string, number>() }

function playFamily(seed: number): string[] {
  const world = drawWorld(createRandom(seed))
  if (world.random.isTrue(0.08)) cutTwice(world)
  for (let step = 1; step <= EDITS; step += 1) {
    const input = drawInput(world)
    if (!input) continue
    const { content } = world
    const plan = planOf(world, content, input)
    if (!plan)
      return [
        `${step}: ${input.answer} was offered and writes nothing`,
        JSON.stringify(input),
      ]
    const after = receiveAll(content, plan.writes)
    const edited: Edited = {
      ...input,
      world,
      content,
      plan,
      after,
      before: {
        rows: calendarOf(content, RANGE),
        series: seriesOf(content, input.row),
      },
      rows: calendarOf(after, RANGE),
    }
    // The same row as in `before`, and not only an equal one.
    edited.row = edited.before.rows.find(
      (one) =>
        textOf(one) === textOf(input.row) &&
        one.date.event === input.row.date.event &&
        one.date.day === input.row.date.day,
    ) as Row
    const faults = CHECKS.flatMap((check) => check(edited))
    if (faults.length > 0)
      return [
        `edit ${step}, ${input.answer}, ${textOf(input.row)} (${input.open.event} ${input.open.day}): ${JSON.stringify(input.edit)}`,
        ...faults,
      ]
    played.edits += 1
    const kind = `${input.edit.do} ${input.answer}`
    played.answers.set(kind, (played.answers.get(kind) ?? 0) + 1)
    receiveSome(world, plan)
    addTask(world, plan.event)
  }
  return []
}

describe("random edits of random series", { timeout: 60_000 }, () => {
  it("keep every rule", () => {
    for (let seed = 1; seed <= FAMILIES; seed += 1)
      expect({ seed, faults: playFamily(seed) }).toEqual({ seed, faults: [] })
    // The seeds still draw every kind of edit.
    expect(played.edits).toBeGreaterThan(FAMILIES * 2)
    for (const answer of ["this", "following", "all"])
      for (const action of ["change", "delete"])
        expect(played.answers.get(`${action} ${answer}`)).toBeGreaterThan(20)
  })
})
