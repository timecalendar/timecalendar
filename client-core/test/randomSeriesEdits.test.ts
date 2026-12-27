import { describe, expect, it } from "vitest"
import {
  dateFormValuesOf,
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
  type SeriesTask,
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
  leavingWrites,
  lineOf,
  moreTasksIn,
  piecesOf,
  type Range,
  receive,
  receiveAll,
  receiveBoth,
  type Row,
  tasksOfNewSeries,
  textOf,
  tasksInAccount,
  tasksOnDevice,
  wallOf,
  withoutTasksOf,
} from "./seriesEdits"
import { createRandom, type Random } from "./sync/simulator/script"

// Random families and random edits, from fixed seeds: what must hold whatever the student
// does. The families are made by edits too, as they are in the hands of a student.

const RANGE: Range = {
  from: new Date("2025-06-01"),
  to: new Date("2027-06-01"),
}
/** The dates that an edit moves stay in the range. */
const LAST_EDIT = new Date("2027-03-01")
const FAMILIES = 400
/** In several tests: one that plays them all takes too long on a slow machine. */
const PER_TEST = 25
const EDITS = 4

const DAY_MS = 24 * 60 * 60 * 1000
const HOUR_MS = 60 * 60 * 1000
const ZONES = ["Europe/Paris", "America/New_York"]

type World = {
  random: Random
  ids: SeriesIds
  zone: string
  content: SeriesContent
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
  const tasks = random.isTrue(0.6)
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

function editOf(typed: Typed, shown: Row["date"], zone: string) {
  if (typed.do !== "change") return typed
  const { texts, time, repeat } = typed
  const opened = dateFormValuesOf(shown)
  const saved = { ...opened, ...texts, ...time?.after }
  const edit: SeriesEdit = { do: "change", form: { opened, saved, zone } }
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

/**
 * A later date moved before the first one of its series, or the first one after others:
 * the order on screen is no longer the one of the names.
 */
function drawCrossing(
  { content, random, zone }: World,
  rows: Row[],
): Pick<Input, "row" | "edit"> | null {
  const family = familyOf(random.pick(rows).date.event)
  const dates = rows
    .filter((row) => isInFamily(family)(row) && seriesOf(content, row))
    .slice(0, 6)
  const [first, ...later] = dates
  if (!first || later.length === 0) return null
  const other = random.pick(later)
  const isLaterMoved = random.isTrue()
  const row = isLaterMoved ? other : first
  const near = isLaterMoved ? first : other
  const { startsAt, endsAt } = row.date
  const [day] = wallOf(near.date.startsAt, zone)
  const to = dayAfter(day, isLaterMoved ? -random.upTo(3) : random.upTo(3))
  const after = timeOf(to, random.pick(HOURS), zone)
  const time = { before: { startsAt, endsAt }, after }
  return { row, edit: { do: "change", time } }
}

/** An edit of one date on screen, with an answer that is offered. */
function drawInput(
  world: World,
  rows = calendarOf(world.content, RANGE),
): Input | null {
  const { content, random } = world
  if (rows.length === 0) return null
  const crossing = random.isTrue(0.25) ? drawCrossing(world, rows) : null
  const shared = sharedDates(content)
  const both = rows.filter(({ date }) => shared.includes(date.event))
  const some = both.length > 0 && random.isTrue(0.7) ? both : rows
  const row =
    crossing?.row ?? random.pick(random.isTrue(0.3) ? some.slice(0, 3) : some)
  if (row.date.startsAt > LAST_EDIT) return null
  const open = { event: row.date.event.id, day: row.date.day }
  const edit = crossing?.edit ?? drawEdit(world, row)
  const shown = row.date
  const question = questionOfSeriesEdit({
    content,
    open,
    edit: editOf(edit, shown, world.zone),
    clock,
  })
  if (!question) return null
  const scopes = scopesOf(question)
  const { answer } = crossing ? (scopes[0] as SeriesScope) : random.pick(scopes)
  return { row, open, edit, shown, question, answer }
}

const planOf = (
  { ids, zone }: World,
  content: SeriesContent,
  { open, edit, shown, answer }: Omit<Input, "row" | "question">,
) => {
  const input = { content, open, edit: editOf(edit, shown, zone), clock }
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

/**
 * The series of the open date. Null when this date is an ordinary event, and when two parts
 * give it: it is of neither.
 */
function seriesOf(content: SeriesContent, { date }: Row): SeriesEvent | null {
  const { event, day } = date
  if (day === null) return null
  if (event.repeat) return event
  const [given, ...others] = allGivenFor(content, event)
  return given && others.length === 0 ? given.event : null
}

/** Its rule gives nothing before the next part, whatever the marks hide. */
const isSilent = ({ events }: SeriesContent, { id }: SeriesEvent) =>
  !calendarOf(
    { events: events.filter(({ repeat }) => repeat), marks: [], tasks: [] },
    RANGE,
  ).some(({ date }) => date.event.id === id)

/** The dates of a part that showed nothing. */
const isOfSilent = (content: SeriesContent, { date }: Row) =>
  content.events.some(
    (event) =>
      event.id === date.event.id && event.repeat && isSilent(content, event),
  )

const isInFamily = (family: string) => (row: Row) =>
  row.date.day !== null && familyOf(row.date.event) === family

/** Its date can move out of the range. */
const isNearEnd = ({ date }: Row) =>
  (date.day ??
    partOf(date.event)?.day ??
    date.startsAt.toISOString().slice(0, 10)) > "2027-04-30"

/** Without its tasks: `checkTasks` says where they go. */
const dateOf = ({ date }: Row) => textOf({ date, tasks: [] })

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

/** Whatever is done to a date of two parts, nothing says a word of them or touches them. */
function checkShared({ content, row, answer, plan }: Edited) {
  const { event, day } = row.date
  if (!sharedDates(content).includes(event)) return []
  played.shared += 1
  const series = new Set(
    content.events.filter(({ repeat }) => repeat).map(({ id }) => id),
  )
  return [
    ...(day === null ? [] : [`it has the name ${day}`]),
    ...(answer === "this" ? [] : [`it offers ${answer}`]),
    ...(plan.writes.some(({ record }) => series.has(record))
      ? ["it writes to a series"]
      : []),
  ]
}

/** The dates that the edit must not touch show exactly as before. */
function checkOthers(edited: Edited) {
  const { content, before, rows, row, answer, plan, after } = edited
  const { series } = before
  const { day } = row.date
  const own = (one: Row) => one.date.event.id === plan.event
  if (!series || !day || answer === "this") {
    // A series that begins shows more dates than the one that was open.
    const others = before.rows.filter((one) => one !== row)
    const isLeft = (one: Row) =>
      !own(one) || (one.date.event === row.date.event && one.date.day !== day)
    return without(
      linesIn(others, dateOf),
      linesIn(rows.filter(isLeft), dateOf),
    )
      .concat(
        plan.event === series?.id
          ? []
          : without(
              linesIn(
                rows.filter((one) => !own(one)),
                dateOf,
              ),
              linesIn(others, dateOf),
            ),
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
  // A new repetition can start its part sooner, when no other date is in between.
  const cut = plan.writes.find(
    (write) =>
      write.do === "create" &&
      write.kind === "personalEvent" &&
      write.fields.repeat,
  )
  const part = after.events.find(
    ({ id }) => id === (answer === "following" ? cut?.record : series.id),
  )
  const start = part?.repeat ? startOf(part) : first
  const isNew = ({ date }: Row) =>
    (date.day ?? "") >= start && (date.day ?? "") < first
  const old = linesIn(before.rows.filter(isLeft), dateOf)
  const now = linesIn(
    rows.filter((one) => isLeft(one) && !isNew(one)),
    dateOf,
  )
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

const wallTimeOf = (time: EventTime, zone: string) => {
  const [day, hour] = wallOf(time.startsAt, zone)
  const [start, end] = [time.startsAt, time.endsAt].map((date) =>
    Date.parse(`${wallOf(date, zone).join("T")}:00.000Z`),
  ) as [number, number]
  const real = time.endsAt.getTime() - time.startsAt.getTime()
  return { day, hour, length: end - start, real }
}

/** Another unit, interval or days of the week than the rule has. */
function isNewRepetition({ repeat }: SeriesEvent, change: RuleChange) {
  const rule = repeat as Required<RuleChange> & Rule
  const { unit = rule.unit, every = rule.every } = change
  if (unit !== rule.unit || every !== rule.every) return true
  const daysOf = (weekdays: readonly Weekday[] | null) =>
    [...(weekdays ?? [weekdayOf(rule.from)])].sort((a, b) => a - b).join()
  return unit === "week" && change.weekdays !== undefined
    ? daysOf(change.weekdays) !== daysOf(rule.weekdays)
    : false
}

/**
 * Where the open date must show: the day, the start and the length that were typed, and
 * where nothing was, those that it has now. A new repetition keeps the day of the form,
 * but for a date that left the others.
 */
function timeWanted(
  { time, repeat }: Change,
  {
    shown,
    now,
    series,
  }: Record<"shown" | "now", Row["date"]> & {
    series: SeriesEvent | null
  },
  zone: string,
): { time: EventTime; isDayKept: boolean } {
  const typed = time?.after ?? shown
  const [was, is, at] = [shown, typed, now].map((one) =>
    wallTimeOf(one, zone),
  ) as [WallTime, WallTime, WallTime]
  const isStartTyped = is.hour !== was.hour
  const isLengthTyped =
    is.length !== was.length && (isStartTyped || is.real !== was.real)
  const isDayKept =
    is.day === was.day &&
    was.day !== at.day &&
    !!repeat &&
    (!series || (now.event === series && isNewRepetition(series, repeat)))
  const day = is.day !== was.day || isDayKept ? is.day : at.day
  const hour = isStartTyped ? is.hour : at.hour
  const isThere = day === at.day && hour === at.hour
  if (isThere && !isLengthTyped) return { time: now, isDayKept }
  const startsAt = isThere ? now.startsAt : instantOf(day, hour, zone)
  const { length, real } = isLengthTyped ? is : at
  const [endDay, endHour] = new Date(
    Date.parse(`${day}T${hour}:00.000Z`) + length,
  )
    .toISOString()
    .slice(0, 16)
    .split("T") as [string, string]
  const end = instantOf(endDay, endHour, zone)
  const endsAt = end > startsAt ? end : new Date(startsAt.getTime() + real)
  return { time: { startsAt, endsAt }, isDayKept }
}
type WallTime = ReturnType<typeof wallTimeOf>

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
  if (!shown.some((one) => isTyped(one) && isNamed(one)))
    return ["the open date is not what was typed"]
  return plan.startsAt?.getTime() === startsAt.getTime()
    ? []
    : ["the plan says another start"]
}

/** Texts, days and hours go to each date that still had those of the series. */
function checkFollowing(edited: Edited) {
  const { edit, answer, before, rows, row, content, world } = edited
  const { series } = before
  const { day } = row.date
  if (edit.do !== "change" || edit.repeat !== undefined) return []
  if (!series || !day || answer === "this") return []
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

/** The event that has a task after a change, worked out from what showed before. */
function ownerAfter(
  { task, old }: { task: SeriesTask; old: Row },
  { plan, answer, row, edit, before }: Edited,
): string {
  const owner = "personalEvent" in task.owner ? task.owner.personalEvent : ""
  const { event, day } = old.date
  // An event of its own keeps what shows on it, also what the series had.
  if (event.id !== owner || !event.repeat) return event.id
  if (owner !== before.series?.id) return owner
  const isOpen = row.date.day === day && row.date.event === event
  if (isOpen && plan.event) return plan.event
  const isAfter = (day ?? "") >= (row.date.day ?? "")
  if (edit.do !== "change" || answer !== "following" || !isAfter) return owner
  const made = plan.writes.find(
    (write) =>
      write.kind === "personalEvent" &&
      write.do === "create" &&
      write.fields.repeat,
  )
  return made?.record ?? plan.event ?? owner
}

const isBefore = ({ date: a }: Row, { date: b }: Row) =>
  a.startsAt.getTime() === b.startsAt.getTime()
    ? (a.day ?? "") < (b.day ?? "")
    : a.startsAt < b.startsAt

/**
 * The tasks of an event of its own show on it, and those of a series on its first date.
 * They leave their series only with their date.
 */
function checkTasks(edited: Edited) {
  const { content, after, before, rows } = edited
  return content.tasks.flatMap((task) => {
    const { id, text } = task
    const holds = ({ tasks }: Row) => tasks.some((one) => one.id === id)
    const [old, now] = [before.rows.find(holds), rows.find(holds)]
    if (!old || !after.tasks.some((one) => one.id === id)) return []
    const wanted = ownerAfter({ task, old }, edited)
    const [first, ...others] = rows.filter(
      (one) =>
        one.date.event.id === wanted || seriesOf(after, one)?.id === wanted,
    )
    if (!first) return isNearEnd(old) ? [] : [`${wanted} shows no more`]
    const place = others.reduce(
      (one, other) => (isBefore(other, one) ? other : one),
      first,
    )
    return now === place
      ? []
      : [`${text} is on ${now && lineOf(now)}, and not on ${lineOf(place)}`]
  })
}

/** A deletion takes nothing but the open series, its dates, and the tasks that they show. */
function checkTaken({ content, before, answer, row, plan }: Edited) {
  const { series, rows } = before
  const isAsked = (one: Row) =>
    one === row ||
    (series !== null &&
      answer !== "this" &&
      seriesOf(content, one) === series &&
      (answer === "all" || (one.date.day ?? "") >= (row.date.day ?? "")))
  const asked = rows.filter(isAsked)
  const events = new Set(asked.map(({ date }) => date.event.id))
  if (answer === "this" && series) events.delete(series.id)
  else if (series) events.add(series.id)
  const tasks = new Set(asked.flatMap((one) => one.tasks.map(({ id }) => id)))
  return plan.writes.flatMap((write) => {
    if (write.do !== "delete") return []
    const { record } = write
    const isOther = write.kind !== "task" && !events.has(record)
    const taken = write.kind === "task" ? [record] : write.tasks
    return [
      ...(isOther ? [record] : []),
      ...taken.filter((id) => !tasks.has(id)),
    ].map((id) => `${id} is deleted, and is not of the ${answer}`)
  })
}

/** After a deletion, only a part that it covered can show dates that did not show. */
function checkNothingNew({ content, edit, before, rows }: Edited) {
  if (edit.do !== "delete") return []
  const read = (one: Row) => `${dateOf(one)} (${one.date.event.id})`
  const shown = new Set(before.rows.map(read))
  return rows
    .filter((one) => !shown.has(read(one)) && !isOfSilent(content, one))
    .map((one) => `a date appears: ${lineOf(one)}`)
}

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
  answer,
  plan,
  rows,
  before,
  after,
}: Edited) {
  const { zone } = world
  const moving = new Set(tasksOfNewSeries(content, plan.writes))
  // When several dates move, those that come first show them until all of them came.
  if (edit.do === "change" && edit.time && answer !== "this")
    for (const { owner, text } of content.tasks)
      if ("personalEvent" in owner && owner.personalEvent === before.series?.id)
        moving.add(text)
  // The hour can come before the rule, which may then leave out every date that takes it.
  const time = edit.do === "change" && edit.time
  const typedHour = time && wallOf(time.after.startsAt, zone)[1]
  const faultsOf = (
    [old, now, next]: [Row[], Row[], Row[]],
    counts: {
      missing?: number
      missingTasks?: number
      moreTasks?: number
    } = {},
  ): string[] => {
    const [first = [], second = [], third = []] = [old, now, next].map((all) =>
      all.filter((one) => !isNearEnd(one)),
    )
    return faultsBetween(
      { before: first, now: second, after: third },
      { zone, moving, ...counts },
    )
  }
  const inBetween = (
    start: SeriesContent,
    writes: SeriesWrite[],
    [old, next]: [Row[], Row[]],
  ) => {
    const moreTasks = moreTasksIn(writes)
    let present = start
    return piecesOf(writes).flatMap((piece, rank) => {
      present = receive(present, piece)
      const now = calendarOf(present, RANGE)
      return faultsOf([old, now, next], { moreTasks }).map(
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
      ...faultsOf(
        [before.rows, now, rows],
        isDate
          ? { missing: 1 }
          : { missingTasks: tasksOfNewSeries(content, plan.writes).size },
      )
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
  const [now, wanted] = [rows, before.rows].map((all) =>
    linesIn(all, detailsOf),
  ) as [string[], string[]]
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
  // Of two dates that read the same, nothing says which.
  if (without(wanted, [text]).includes(text)) return []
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
  if (!before.series) return []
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
  // Without the tasks: they stay on a date that was the first one meanwhile.
  const [now, wanted] = [linesIn(rows, dateOf), linesIn(before.rows, dateOf)]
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
  const { content, question, answer, plan, before, row, edit } = edited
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
  if (scope?.dates === null || (end && end > "2027-04-30")) return faults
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
  const left = edited.rows.filter((one) => !isOfSilent(content, one))
  const gone = rows.length - left.length
  if (edit.do === "delete" && gone !== dates)
    faults.push(`${gone} dates are gone, and not ${dates}`)
  return faults
}

/**
 * On its first date, "the following ones" are all of them. On its last one, they are
 * this one alone.
 */
function checkOffered({ content, question, before, row, edit }: Edited) {
  const { series, rows } = before
  if (!series || edit.do === "own") return []
  if (edit.do === "change" && edit.repeat !== undefined) return []
  const names = rows
    .filter(({ date }) => seriesOf(content, { date, tasks: [] }) === series)
    .map(({ date }) => date.day ?? "")
  const day = row.date.day ?? ""
  const isBetween =
    names.some((name) => name < day) && names.some((name) => name > day)
  const isOffered = scopesOf(question).some(
    ({ answer }) => answer === "following",
  )
  // A day that the others cannot follow is for this date only.
  const isAsked = edit.do === "delete" || !edit.time
  if (isOffered === isBetween || (!isOffered && !isAsked)) return []
  return [
    `the following ones are ${isOffered ? "" : "not "}offered on ${day}, one of ${names.join()}`,
  ]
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
  if (edit.do !== "change") return []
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
    edit: editOf(edit, shown, world.zone),
    clock,
  })
  if (!row || !question) return []
  const { answer } = world.random.pick(scopesOf(question))
  const save = (typed: Change, date: Row["date"]) => {
    const input = { open, edit: typed, shown: date, answer }
    const plan = planOf(world, present, input)
    if (!plan) return null
    const rows = calendarOf(receiveAll(present, plan.writes), RANGE)
    return { plan, rows }
  }
  const saved = save(edit, shown)
  if (!saved) return ["elsewhere: an answer was offered and writes nothing"]
  const now = row.date
  const series = seriesOf(present, row)
  const { time: wanted, isDayKept } = timeWanted(
    edit,
    { shown, now, series },
    world.zone,
  )
  // An event that shows once only gets what was typed.
  const isAlone = now.day === null && !edit.repeat
  const isTimeTyped = edit.time && !isSameTime(shown, edit.time.after)
  const alone = isTimeTyped ? edit.time?.after : undefined
  const after = isAlone ? (alone ?? now) : wanted
  const time = { before: now, after }
  const faults = checkOpen({
    ...saved,
    edit: { ...edit, time },
    shown: now,
    row,
    answer,
    before: { rows: old, series },
  })
  // A form that opened after the other change writes the same, on every date.
  if (!isDayKept) {
    const fresh = save({ ...edit, time }, now)
    if (!fresh) faults.push("a form that opened since writes nothing")
    else {
      const [lines, others] = [saved, fresh].map(({ rows }) => linesIn(rows))
      if (lines!.join() !== others!.join())
        faults.push("a form that opened since writes something else")
    }
  }
  return faults.map(
    (fault) =>
      `after ${other.answer} ${JSON.stringify(other.edit)} elsewhere, ${answer}: ${fault}`,
  )
}

const CHECKS = [
  checkShared,
  checkOthers,
  checkTyped,
  checkOpen,
  checkFollowing,
  checkDeleted,
  checkCreated,
  checkRules,
  checkTasks,
  checkTaken,
  checkNothingNew,
  checkMessages,
  checkUndo,
  checkOwnDate,
  checkReturn,
  checkOffered,
  checkScope,
  checkIds,
  checkElsewhere,
]

/** The other parts that start on the same day as this one, and that show dates. */
function twinsOf(content: SeriesContent, series: SeriesEvent | null) {
  if (!series?.repeat) return []
  return content.events.filter(
    (event) =>
      event !== series &&
      event.repeat &&
      familyOf(event) === familyOf(series) &&
      startOf(event) === startOf(series) &&
      !isSilent(content, event),
  )
}

/** A part that shows nothing is left as it is, with its tasks. */
function checkSilent({ content, plan }: Pick<Edited, "content" | "plan">) {
  const silent = content.events.filter(
    (event) => event.repeat && isSilent(content, event),
  )
  const ids = new Set(silent.map(({ id }) => id))
  for (const { id, owner } of content.tasks)
    if ("personalEvent" in owner && ids.has(owner.personalEvent)) ids.add(id)
  return [...plan.writes, ...plan.undo].flatMap(({ do: action, record }) =>
    ids.has(record) ? [`${record} shows nothing, and gets a ${action}`] : [],
  )
}

/** The account has the tasks of the device, also when the undo comes before the sync. */
const checkAccount = ({ content, plan }: Pick<Edited, "content" | "plan">) =>
  [plan.writes, [...plan.writes, ...plan.undo]].flatMap((writes) => {
    const sent = tasksInAccount(content, writes)
    const wanted = tasksOnDevice(content, writes)
    return [
      ...without(wanted, sent).map((task) => `the account has not ${task}`),
      ...without(sent, wanted).map((task) => `the account has ${task}`),
    ]
  })

const isIn = (events: readonly SeriesEvent[]) => {
  const ids = new Set(events.map(({ id }) => id))
  return ({ date }: Row) => ids.has(date.event.id)
}

/** The changed dates that two parts both give: nothing says whose they are. */
const sharedDates = (content: SeriesContent) =>
  content.events.filter(
    (event) =>
      partOf(event) && !event.repeat && allGivenFor(content, event).length > 1,
  )

/** All that shows of an event, whatever family it belongs to. */
const shownBy = (row: Row) => `${detailsOf(row)} ${row.date.event.id}`

type Leaving = Input & {
  world: World
  content: SeriesContent
  plan: SeriesPlan
  /** The series of the open date, and the other parts of the same day. */
  part: SeriesEvent
  twins: SeriesEvent[]
  /** This part, or the other ones when it is the first series, which names the family. */
  leavers: SeriesEvent[]
}

/** A part leaves its family and nothing changes on screen, record by record. */
function checkLeaving(leaving: Leaving) {
  const { content, plan, leavers } = leaving
  const writes = leavingWrites(plan.writes)
  if (writes.length === 0) return ["the part does not leave its family"]
  const pieces = piecesOf(writes)
  let present = content
  const faults = pieces.flatMap((piece, rank) => {
    present = receive(present, piece)
    const left = withoutTasksOf(content, pieces.slice(0, rank + 1))
    const wanted = linesIn(calendarOf(left, RANGE), shownBy)
    const now = linesIn(calendarOf(present, RANGE), shownBy)
    return [...without(wanted, now), ...without(now, wanted)].map(
      (line) => `leaving, ${rank + 1} of ${writes.length}: ${line}`,
    )
  })
  for (const { id } of leavers) {
    const left = present.events.find((event) => event.id === id) ?? null
    if (twinsOf(present, left).length > 0) faults.push(`${id} has not left`)
  }
  return faults
}

/** The content without the dates of two parts: their names stay hidden. */
function withoutShared(content: SeriesContent): SeriesContent {
  const shared = sharedDates(content)
  const marks = shared.map((event) => ({
    date: partOf(event) as { event: string; day: string },
    hidden: true,
  }))
  return {
    ...content,
    events: content.events.filter((event) => !shared.includes(event)),
    marks: [...content.marks, ...marks] as SeriesContent["marks"],
    tasks: content.tasks.filter(
      ({ owner }) =>
        !("personalEvent" in owner) ||
        shared.every(({ id }) => id !== owner.personalEvent),
    ),
  }
}

/** What a student has who never received the other parts. */
const withoutTwins = ({
  content,
  twins,
}: Pick<Leaving, "content" | "twins">): SeriesContent => ({
  ...content,
  events: content.events.filter((event) => !twins.includes(event)),
  tasks: content.tasks.filter(
    ({ owner }) =>
      !("personalEvent" in owner) ||
      twins.every(({ id }) => id !== owner.personalEvent),
  ),
})

/** Only the first records arrived of a part that leaves. */
const isLeavingAlready = ({ content, leavers }: Leaving) =>
  leavers.some(({ id }) =>
    content.events.some((event) => partOf(event)?.event === id),
  )

/** Where an edit of a series of its own is not the one of a part. */
function isReadOtherwise({ world, content, part }: Leaving, edit: Typed) {
  if (edit.do !== "change" || !edit.repeat) return false
  const { from, shift } = part.repeat as Rule
  const start = dayAfter(startOf(part), shift)
  const isBeforeAnother = content.events.some(
    (event) =>
      event.repeat &&
      familyOf(event) === familyOf(part) &&
      startOf(event) > startOf(part),
  )
  // A new repetition of a series of its own can start before the parts did, or go on
  // after the next one, and "all" counts from the first date that showed.
  const to = edit.time && wallOf(edit.time.after.startsAt, world.zone)[0]
  return (
    (to !== undefined && to < start) ||
    (isBeforeAnother && edit.repeat.until !== undefined) ||
    from < start
  )
}

/** The question and the dates are those of a student who has this part only. */
function checkAsAlone(leaving: Leaving) {
  const { world, content, plan, edit, open, shown, answer, twins } = leaving
  if (isLeavingAlready(leaving) || isReadOtherwise(leaving, edit)) return []
  const isLeft = isIn([...twins, ...sharedDates(content)])
  const alone = withoutTwins({ content: withoutShared(content), twins })
  const input = { open, edit: editOf(edit, shown, world.zone), clock }
  const [asked, wanted] = [content, alone].map((one) =>
    JSON.stringify(questionOfSeriesEdit({ ...input, content: one })),
  )
  if (asked !== wanted) return [`it asks ${asked}, and alone ${wanted}`]
  const other = planOf(world, alone, { open, edit, shown, answer })
  if (!other) return ["alone, it writes nothing"]
  const kept = new Set(alone.tasks.map(({ id }) => id))
  const writes = plan.writes.filter(
    ({ do: action, kind, record }) =>
      kind !== "task" || action === "create" || kept.has(record),
  )
  const rows = calendarOf(
    receiveAll({ ...content, tasks: alone.tasks }, writes),
    RANGE,
  ).filter((row) => !isLeft(row))
  const now = linesIn(rows)
  const then = linesIn(calendarOf(receiveAll(alone, other.writes), RANGE))
  return [
    ...without(then, now).map((line) => `only alone: ${line}`),
    ...without(now, then).map((line) => `only with the other part: ${line}`),
  ]
}

/** The dates of the other parts stay as they were. */
function checkTwins({ content, plan, twins }: Leaving) {
  const read = (from: SeriesContent) =>
    linesIn(calendarOf(from, RANGE).filter(isIn(twins)), shownBy)
  const [old, now] = [read(content), read(receiveAll(content, plan.writes))]
  return [...without(old, now), ...without(now, old)].map(
    (line) => `the other part changed: ${line}`,
  )
}

/** A date of two parts stays as it is, with its tasks, and is an ordinary event after. */
function checkSharedStay({ content, plan }: Leaving) {
  const shared = sharedDates(content)
  played.sharedStay += shared.length
  const after = receiveAll(content, plan.writes)
  const read = (from: SeriesContent) =>
    linesIn(calendarOf(from, RANGE).filter(isIn(shared)), shownBy)
  const [old, now] = [read(content), read(after)]
  return [...without(old, now), ...without(now, old)].map(
    (line) => `a date of two parts changed: ${line}`,
  )
}

type Both = readonly [SeriesWrite[], SeriesWrite[]]

const inBothOrders = (...[one, two]: Both): Both[] => [
  [one, two],
  [two, one],
]

/** Two devices each edit one of the parts: both edits hold, and no date comes back. */
function checkBothAtOnce({ world, content, plan, twins }: Leaving) {
  const rows = calendarOf(content, RANGE)
  const row = rows.find(isIn(twins))
  const other = row && drawInput(world, [row])
  const sent = other && planOf(world, content, other)
  if (!sent) return []
  // A part that shows nothing is no longer ended by the next ones when both of them leave.
  const ignored = isIn(
    content.events.filter((one) => one.repeat && isSilent(content, one)),
  )
  const read = (from: SeriesContent) =>
    linesIn(calendarOf(from, RANGE).filter((one) => !ignored(one)))
  const before = read(content)
  const [one, two] = [plan, sent].map(({ writes }) =>
    read(receiveAll(content, writes)),
  ) as [string[], string[]]
  const wanted = [
    ...without(two, without(before, one)),
    ...without(one, before),
  ]
  return inBothOrders(plan.writes, sent.writes).flatMap((writes) => {
    const now = read(receiveBoth(content, writes))
    return [
      ...without(wanted, now).map((line) => `both at once, without ${line}`),
      ...without(now, wanted).map((line) => `both at once, with ${line}`),
    ].map((fault) => `${fault} (${other.answer} ${JSON.stringify(other.edit)})`)
  })
}

/**
 * Two devices edit the same part: they give what they would once the parts are apart. The
 * second device may not have received the other parts yet.
 */
function checkSameAtOnce(leaving: Leaving) {
  const { world, content, plan, part } = leaving
  if (isLeavingAlready(leaving)) return []
  const rows = calendarOf(content, RANGE)
  const next = drawInput(
    world,
    rows.filter((row) => seriesOf(content, row) === part),
  )
  if (!next) return []
  const inputs = [leaving, next]
  // "All" can bring the dates back that the other device deletes, but for its changed ones.
  const hasChanged = content.events.some(
    (event) =>
      partOf(event) &&
      !event.repeat &&
      givenFor(content, event)?.event === part,
  )
  const isGone = ({ edit, answer }: Input) =>
    edit.do === "delete" && answer !== "this"
  if (hasChanged && inputs.some(isGone)) return []
  // The other device brings back the series that "Jamais" ended, and with it the names that
  // this device showed again, one of a date of two parts too.
  const isEnded = ({ edit }: Input) =>
    edit.do === "change" && edit.repeat === null
  if (sharedDates(content).length > 0 && inputs.some(isEnded)) return []
  const writesIn = (from: SeriesContent, input: Input) =>
    planIfOffered({ ...world, content: from }, input)?.writes ?? []
  // The one that has not received them names the family, and only the first series does. A
  // date of both is one of its own there.
  const isUnseen =
    !partOf(part) && sharedDates(content).length === 0 && world.random.isTrue()
  const apart = receiveAll(content, leavingWrites(plan.writes))
  const one = writesIn(content, leaving)
  const two = writesIn(isUnseen ? withoutTwins(leaving) : content, next)
  if (one.length === 0 || two.length === 0) return []
  played.same += 1
  const read = (from: SeriesContent, writes: Both) =>
    linesIn(calendarOf(receiveBoth(from, writes), RANGE))
  const later = inBothOrders(writesIn(apart, leaving), writesIn(apart, next))
  return inBothOrders(one, two).flatMap((writes, turn) => {
    const now = read(content, writes)
    const wanted = read(apart, later[turn] as Both)
    return [
      ...without(wanted, now).map((line) => `without ${line}`),
      ...without(now, wanted).map((line) => `with ${line}`),
    ].map(
      (fault) =>
        `same part at once, ${turn}${isUnseen ? ", unseen" : ""}: ${fault} (${next.answer} ${JSON.stringify(next.edit)})`,
    )
  })
}

const LEAVING_CHECKS = [
  checkLeaving,
  checkAsAlone,
  checkTwins,
  checkSharedStay,
  checkBothAtOnce,
  checkSameAtOnce,
]

/** The edit of a device, when the answer is one that is offered. */
function planIfOffered(
  world: World,
  input: Omit<Input, "row" | "question">,
): SeriesPlan | null {
  const { content } = world
  const { open, edit, shown, answer } = input
  const question = questionOfSeriesEdit({
    content,
    open,
    edit: editOf(edit, shown, world.zone),
    clock,
  })
  const isOffered =
    question && scopesOf(question).some((one) => one.answer === answer)
  return isOffered ? planOf(world, content, input) : null
}

/** The whole first series moved to the day where another device cuts it. */
function moveFirstTo(world: World, rows: Row[], { date: cut }: Row) {
  const { random, zone } = world
  const row = rows.find(({ date }) => date.event.id === cut.event.id)
  if (!row || partOf(row.date.event)) return null
  const { startsAt, endsAt, event, day } = row.date
  const [to] = wallOf(cut.startsAt, zone)
  const weekdays = [...new Set([weekdayOf(to), ...pickWeekdays(random)])]
  const edit: Change = {
    do: "change",
    time: { before: { startsAt, endsAt }, after: timeOf(to, HOURS[0], zone) },
    repeat: { unit: "week", weekdays },
  }
  const open = { event: event.id, day }
  return planIfOffered(world, { open, edit, shown: row.date, answer: "all" })
}

function giveTask(world: World, event: string) {
  const { content, random } = world
  world.count += 1
  const { count } = world
  const task = {
    id: `task ${count}`,
    owner: { personalEvent: event },
    text: `Task ${count}`,
    done: random.isTrue(),
    position: "V",
  }
  world.content = { ...content, tasks: [...content.tasks, task] }
}

/** The device that cut the series also changes a date of its part, on a day of both often. */
function changeOneOf(world: World, { writes, event }: SeriesPlan) {
  const content = receiveAll(world.content, writes)
  const rows = calendarOf(content, RANGE).filter(
    ({ date }) => date.event.id === event && date.day,
  )
  if (rows.length === 0) return []
  const { date } = world.random.pick(rows)
  const open = { event: date.event.id, day: date.day }
  const edit: Change = { do: "change", texts: { title: "One of them" } }
  const input = { open, edit, shown: date, answer: "this" } as const
  return planIfOffered({ ...world, content }, input)?.writes ?? []
}

/** Two devices each start a part on the same day, then both sync. */
function cutTwice(world: World) {
  const { content, random } = world
  const rows = calendarOf(content, RANGE).filter(({ date }) => date.day)
  if (rows.length === 0) return
  const row = random.pick(random.isTrue() ? rows.slice(0, 4) : rows)
  const open = { event: row.date.event.id, day: row.date.day }
  const cut = (title: string) => {
    const edit: Change = { do: "change", texts: { title } }
    if (random.isTrue(0.4)) edit.repeat = drawRule(world, row)
    const time = random.isTrue(0.3) ? drawTime(world, row) : undefined
    if (time) edit.time = time
    Object.assign(edit, withPickedDay(world, row, edit))
    const input = { open, edit, shown: row.date }
    return planIfOffered(world, { ...input, answer: "following" })
  }
  const one = cut("Device A")
  const two = random.isTrue(0.4)
    ? moveFirstTo(world, rows, row)
    : cut("Device B")
  if (!one || !two) return
  const writes = [...one.writes]
  if (random.isTrue(0.8)) writes.push(...changeOneOf(world, one))
  world.content = receiveBoth(content, [writes, two.writes])
  // A part keeps tasks of its own once it was deleted and brought back.
  const parts = world.content.events.filter(({ repeat }) => repeat)
  if (random.isTrue(0.3)) giveTask(world, random.pick(parts).id)
  if (random.isTrue(0.4)) silenceOne(world, parts, row.date.day as string)
  played.twins += 1
}

/** A part whose rule starts after the next part does: nothing shows of it. */
function silenceOne(world: World, parts: SeriesEvent[], day: string) {
  const { content, random } = world
  const same = parts.filter((event) => partOf(event)?.day === day)
  const [silent] = same
  if (!silent) return
  const next = dayAfter(day, 5 + random.upTo(20))
  const { zone } = world
  const from = dayAfter(next, random.upTo(9))
  const made = (id: string, start: string, first: string): SeriesEvent => ({
    ...silent,
    id,
    title: `Title of ${id}`,
    time: timeOf(first, HOURS[0], zone),
    repeat: {
      from: first,
      shift: 0,
      every: 1,
      unit: "week",
      weekdays: null,
      until: dayAfter(first, 20),
      zone,
    },
    partOf: { event: familyOf(silent), day: start },
  })
  // Before or after the other parts by its id.
  const id = random.pick(["a silent part", "z silent part"])
  world.content = {
    ...content,
    events: [
      ...content.events,
      made(id, day, from),
      made("a later part", next, next),
    ],
  }
  played.silent += 1
}

/** Now and then, the next edit is made where only the first records arrived. */
function receiveSome(world: World, { writes }: SeriesPlan) {
  const pieces = piecesOf(writes)
  const isCut = world.random.isTrue(0.15)
  const count = isCut ? world.random.upTo(pieces.length) : pieces.length
  const received = pieces.slice(0, count)
  world.content = receiveAll(world.content, received)
  for (const { do: action, record } of received)
    if (action === "delete") world.deleted.add(record)
}

/** Now and then, the date that was just edited gets a task. A series never gets one. */
function addTask(world: World, event: string | null) {
  const { content } = world
  if (!content.events.some(({ id, repeat }) => id === event && !repeat)) return
  if (event && world.random.isTrue(0.4)) giveTask(world, event)
}

const played = {
  edits: 0,
  twins: 0,
  silent: 0,
  shared: 0,
  sharedStay: 0,
  leaving: 0,
  first: 0,
  same: 0,
  answers: new Map<string, number>(),
}

const isShownIn =
  ({ row }: Input) =>
  (one: Row) =>
    textOf(one) === textOf(row) &&
    one.date.event.id === row.date.event.id &&
    one.date.day === row.date.day

function playFamily(seed: number): string[] {
  const world = drawWorld(createRandom(seed))
  const cutAt = world.random.isTrue(0.5) ? 1 + world.random.upTo(EDITS) : 0
  for (let step = 1; step <= EDITS; step += 1) {
    if (step === cutAt) cutTwice(world)
    const input = drawInput(world)
    if (!input) continue
    let { content } = world
    const planned = planOf(world, content, input)
    if (!planned)
      return [
        `${step}: ${input.answer} was offered and writes nothing`,
        JSON.stringify(input),
      ]
    const rows = calendarOf(content, RANGE)
    const row = rows.find(isShownIn(input)) as Row
    const part = seriesOf(content, row)
    const twins = twinsOf(content, part)
    // Nothing was typed: the parts stay as they are.
    if (twins.length > 0 && planned.writes.length === 0) continue
    let plan = planned
    const left = checkSilent({ content, plan })
    left.push(...checkAccount({ content, plan }))
    if (part && twins.length > 0) {
      played.leaving += 1
      if (!partOf(part)) played.first += 1
      const leavers = part.id === familyOf(part) ? twins : [part]
      const leaving = { ...input, world, content, plan, part, twins, leavers }
      left.push(...LEAVING_CHECKS.flatMap((check) => check(leaving)))
      // The rest is an edit of a series of its own.
      const { length } = leavingWrites(plan.writes)
      content = receiveAll(content, plan.writes.slice(0, length))
      plan = { ...plan, writes: plan.writes.slice(length) }
    }
    const after = receiveAll(content, plan.writes)
    const edited: Edited = {
      ...input,
      world,
      content,
      plan,
      after,
      before: {
        rows: calendarOf(content, RANGE),
        series: null,
      },
      rows: calendarOf(after, RANGE),
    }
    // The same row as in `before`, and not only an equal one.
    edited.row = edited.before.rows.find(isShownIn(input)) as Row
    edited.before.series = seriesOf(content, edited.row)
    const faults = [...left, ...CHECKS.flatMap((check) => check(edited))]
    if (faults.length > 0)
      return [
        `edit ${step}, ${input.answer}, ${textOf(input.row)} (${input.open.event} ${input.open.day}): ${JSON.stringify(input.edit)}`,
        ...faults,
      ]
    played.edits += 1
    const kind = `${input.edit.do} ${input.answer}`
    played.answers.set(kind, (played.answers.get(kind) ?? 0) + 1)
    receiveSome(world, planned)
    addTask(world, plan.event)
  }
  return []
}

describe("random edits of random series", { timeout: 60_000 }, () => {
  const firsts = Array.from(
    { length: FAMILIES / PER_TEST },
    (_, rank) => rank * PER_TEST + 1,
  )

  it.each(firsts)("keep every rule, from %i", (first) => {
    for (let seed = first; seed < first + PER_TEST; seed += 1)
      expect({ seed, faults: playFamily(seed) }).toEqual({ seed, faults: [] })
  })

  it("still draw every kind of edit", () => {
    console.log(JSON.stringify(played))
    expect(played.edits).toBeGreaterThan(FAMILIES * 2)
    expect(played.shared).toBeGreaterThan(10)
    expect(played.sharedStay).toBeGreaterThan(10)
    for (const answer of ["this", "following", "all"])
      for (const action of ["change", "delete"])
        expect(played.answers.get(`${action} ${answer}`)).toBeGreaterThan(20)
  })
})
