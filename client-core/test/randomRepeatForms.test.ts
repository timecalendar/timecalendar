import { describe, expect, it } from "vitest"
import {
  choiceOf,
  type Day,
  datesBetween,
  type EventFormValues,
  familyOf,
  planSeriesEdit,
  questionOfSeriesEdit,
  readRepeat,
  readRepeatForm,
  type Repeat,
  type RepeatChoice,
  type RepeatEnd,
  type RepeatFormInput,
  type SeriesContent,
  type SeriesEdit,
  type SeriesEvent,
  type SeriesWrite,
  type ShownDate,
  type Weekday,
} from "../src/events"
import { faultsOf } from "./repeatForms"
import { clock, createIds, receiveAll, receiveBoth } from "./seriesEdits"
import { createRandom, type Random } from "./sync/simulator/script"

// Random series and random forms, from fixed seeds: for each answer that is offered, the
// number of dates, the last one and the next ones that the form says are those that the
// calendar shows once it is saved. The dates that were moved, deleted or cut were so by
// edits too, as they are in the hands of a student.

const SERIES = 400
/** In several tests: one that plays them all takes too long on a slow machine. */
const PER_TEST = 20
/** More than a day, over the night when the clocks change: the first seeds have none. */
const RARE = [60226]
const FORMS = 5
const DAY_MS = 24 * 60 * 60 * 1000
const HOUR_MS = 60 * 60 * 1000
const ZONES = ["Europe/Paris", "America/New_York"] as const
const UNITS = ["day", "week", "week", "week", "month", "year"] as const

type Row = ShownDate<SeriesEvent>

const numberOfDay = (day: Day) => Date.parse(day) / DAY_MS
const dayOfNumber = (day: number): Day =>
  new Date(day * DAY_MS).toISOString().slice(0, 10)
/** 1 January 1970 was a Thursday. */
const weekdayOf = (day: number) => (((day + 3) % 7) + 1) as Weekday
const offsetOf = (date: Date, zone: string) =>
  (clock(zone)?.(date) ?? 0) * 60_000

const dayIn = (date: Date, zone: string) =>
  Math.floor((date.getTime() + offsetOf(date, zone)) / DAY_MS)

const formOf = (event: SeriesEvent, time = event.time): EventFormValues => ({
  title: event.title,
  color: event.color,
  startsAt: time.startsAt,
  endsAt: time.endsAt,
  location: event.location ?? "",
  description: event.description ?? "",
})

function weekdaysIn(random: Random): Weekday[] {
  const days = ([1, 2, 3, 4, 5, 6, 7] as const).filter(() => random.isTrue(0.3))
  return days.length > 0 ? days : [random.pick([1, 4] as const)]
}

/** A new event on a day of autumn, before or after the clocks change. */
function newEvent(random: Random, zone: string): SeriesEvent {
  const day = numberOfDay("2026-09-14") + random.upTo(60)
  const start = day * DAY_MS + random.pick([2.5, 9, 18, 23]) * HOUR_MS
  const startsAt = new Date(start - offsetOf(new Date(start), zone))
  const length = random.pick([1, 2, 26]) * HOUR_MS
  return {
    id: "event",
    title: "Basket",
    color: "#4CAF50",
    time: { startsAt, endsAt: new Date(startsAt.getTime() + length) },
    location: null,
    description: null,
  }
}

function withRepeat(
  event: SeriesEvent,
  random: Random,
  zone: string,
): SeriesEvent {
  const { startsAt } = event.time
  const shown = startsAt.getTime() + offsetOf(startsAt, zone)
  const start = Math.floor(shown / DAY_MS)
  const from = dayOfNumber(start)
  const unit = random.pick(UNITS)
  const others = [...new Set([weekdayOf(start), ...weekdaysIn(random)])]
  const isPicked = unit === "week" && others.length > 1 && random.isTrue(0.4)
  const length = random.upTo(unit === "year" ? 1500 : 150)
  const repeat = readRepeat(
    {
      from,
      shift: 0,
      every: random.pick([1, 1, 1, 2, 3]),
      unit,
      weekdays: isPicked ? others.sort((a, b) => a - b) : null,
      until: random.isTrue(0.6) ? dayOfNumber(start + length) : null,
      zone,
    },
    clock,
  )
  return repeat ? { ...event, repeat } : event
}

const rowsOf = (content: SeriesContent): Row[] =>
  datesBetween(
    content,
    { from: new Date("2026-06-01"), to: new Date("2027-03-01") },
    clock,
  ).slice(0, 25)

const openOf = ({ event, day }: Row) => ({ event: event.id, day })

/** Another day, another hour, or both. */
function movedIn(random: Random, row: Row): EventFormValues {
  const days = random.pick([0, 0, -2, -1, 1, 2, 9])
  const hours = random.pick([0, 0, 0, 3, -2])
  const move = (date: Date) =>
    new Date(date.getTime() + days * DAY_MS + hours * HOUR_MS)
  const { startsAt, endsAt } = row
  const time = { startsAt: move(startsAt), endsAt: move(endsAt) }
  return formOf(row.event, time)
}

/** An edit of the series, and an answer that is offered. */
function writesIn(
  content: SeriesContent,
  random: Random,
  zone: string,
  ids: ReturnType<typeof createIds>,
): SeriesWrite[] {
  const rows = rowsOf(content)
  if (rows.length === 0) return []
  const row = random.pick(rows)
  const opened = formOf(row.event, row)
  const edit: SeriesEdit = random.isTrue(0.35)
    ? { do: "delete" }
    : {
        do: "change",
        form: { opened, saved: movedIn(random, row), zone },
        ...(random.isTrue(0.2) && {
          repeat: { unit: "week", every: 1, weekdays: weekdaysIn(random) },
        }),
      }
  const asked = { content, open: openOf(row), edit, clock }
  const question = questionOfSeriesEdit(asked)
  if (!question) return []
  const answer =
    question.ask === "choose"
      ? random.pick([...question.answers, ...question.answers.slice(0, 1)])
          .answer
      : question.answer
  return planSeriesEdit({ ...asked, question, answer, ids })?.writes ?? []
}

/** What a student, or two devices at once, did to the series before. */
function changeSome(
  content: SeriesContent,
  random: Random,
  zone: string,
  ids: ReturnType<typeof createIds>,
): SeriesContent {
  const writes = writesIn(content, random, zone, ids)
  const after = random.isTrue(0.25)
    ? receiveBoth(content, [writes, writesIn(content, random, zone, ids)])
    : receiveAll(content, writes)
  const own = after.events.find(({ partOf, repeat }) => partOf && !repeat)
  if (!own || random.isTrue(0.85)) return after
  // Another device moved the same date, and both stay.
  const move = (date: Date) => new Date(date.getTime() + DAY_MS)
  const { startsAt, endsAt } = own.time
  const time = { startsAt: move(startsAt), endsAt: move(endsAt) }
  const twin = { ...own, id: ids.newId(), time }
  return { ...after, events: [...after.events, twin] }
}

/** The days that the series already has, picked by hand. */
const sameDays = ({ every, unit, weekdays, from }: Repeat): RepeatChoice => ({
  every,
  unit,
  weekdays:
    unit === "week" ? (weekdays ?? [weekdayOf(numberOfDay(from))]) : null,
})

function choiceIn(random: Random, repeat: Repeat | null): RepeatChoice {
  if (repeat && random.isTrue(0.2)) return choiceOf(repeat)
  if (repeat && random.isTrue(0.15)) return sameDays(repeat)
  const unit = random.pick(UNITS)
  const isPicked = unit === "week" && random.isTrue(0.6)
  return {
    every: random.pick([1, 1, 2, 3]),
    unit,
    weekdays: isPicked ? weekdaysIn(random) : null,
  }
}

function endIn(random: Random, start: Date): RepeatEnd {
  const by = random.pick(["never", "date", "date", "times", "times"] as const)
  if (by === "never") return { by }
  if (by === "times") return { by, times: 1 + random.upTo(14) }
  const day = Math.floor(start.getTime() / DAY_MS) + random.upTo(90) - 5
  return { by, day: dayOfNumber(day) }
}

/** A new repetition from some days before the open date, on both days or on one. */
function earlierIn(random: Random, row: Row, zone: string) {
  const days = random.pick([-6, -5, -4, -3, -2, -1])
  const move = (date: Date) => new Date(date.getTime() + days * DAY_MS)
  const { startsAt, endsAt } = row
  const time = { startsAt: move(startsAt), endsAt: move(endsAt) }
  const dayOf = (date: Date) => weekdayOf(dayIn(date, zone))
  const picked = new Set([
    dayOf(time.startsAt),
    random.isTrue() ? dayOf(startsAt) : random.pick(weekdaysIn(random)),
  ])
  const weekdays = [...picked].sort((a, b) => a - b)
  const choice: RepeatChoice = { every: 1, unit: "week", weekdays }
  return { saved: formOf(row.event, time), choice }
}

/** A date that was moved alone, and opened again to give its series other days. */
function movedFirst(
  content: SeriesContent,
  random: Random,
  zone: string,
  ids: ReturnType<typeof createIds>,
): RepeatFormInput | null {
  const rows = rowsOf(content)
  if (rows.length === 0) return null
  const row = random.pick(rows)
  const { saved, choice } = earlierIn(random, row, zone)
  const form = { opened: formOf(row.event, row), saved, zone }
  const edit = { do: "change", form } as const
  const asked = { content, open: openOf(row), edit, clock }
  const question = questionOfSeriesEdit(asked)
  const plan =
    question && planSeriesEdit({ ...asked, question, answer: "this", ids })
  if (!plan?.event || row.day === null) return null
  const weekdays = random.isTrue()
    ? choice.weekdays
    : [...new Set([...weekdaysIn(random), ...(choice.weekdays ?? [])])]
        .filter((day) => day !== weekdayOf(dayIn(saved.startsAt, zone)))
        .sort((a, b) => a - b)
  return {
    content: receiveAll(content, plan.writes),
    open: { event: plan.event, day: row.day },
    form: { opened: saved, saved },
    repeat: {
      choice: { ...choice, weekdays: weekdays?.length ? weekdays : null },
      end: endIn(random, saved.startsAt),
    },
    zone,
    clock,
  }
}

/** The end that the form shows already, by its day or by its number of times. */
function sameEnd(input: RepeatFormInput, random: Random): RepeatEnd {
  const { end, dates } = readRepeatForm(input)
  return dates && random.isTrue(0.3) ? { by: "times", times: dates.count } : end
}

/** A form that a student could fill in, on a date of the calendar or on a new event. */
function inputIn(
  content: SeriesContent,
  random: Random,
  zone: string,
): RepeatFormInput | null {
  const rows = rowsOf(content)
  const isNew = rows.length === 0 || random.isTrue(0.1)
  const event = newEvent(random, zone)
  const row = isNew ? { event, day: null, ...event.time } : random.pick(rows)
  const opened = formOf(row.event, row)
  const earlier =
    !isNew && random.isTrue(0.2) ? earlierIn(random, row, zone) : null
  const saved =
    earlier?.saved ?? (random.isTrue(0.4) ? movedIn(random, row) : opened)
  const repeat =
    row.event.repeat ??
    content.events.find(
      (one) => one.repeat && familyOf(one) === familyOf(row.event),
    )?.repeat ??
    null
  const isChoice = !repeat || random.isTrue(0.6)
  const choice = earlier?.choice ?? choiceIn(random, repeat as Repeat | null)
  const input: RepeatFormInput = {
    content,
    open: isNew ? null : openOf(row),
    form: { opened, saved },
    repeat: {
      ...((isChoice || earlier) && { choice }),
    },
    zone,
    clock,
  }
  if (random.isTrue(0.2)) return input
  const isSame = random.isTrue(0.15)
  const end = isSame ? sameEnd(input, random) : endIn(random, saved.startsAt)
  return { ...input, repeat: { ...input.repeat, end } }
}

const textOf = ({ content, open, form, repeat }: RepeatFormInput) =>
  JSON.stringify({ events: content.events, open, form, repeat })

describe("random forms", () => {
  const seen: Record<string, number> = {}
  const count = (name: string) => (seen[name] = (seen[name] ?? 0) + 1)
  const firsts = Array.from(
    { length: SERIES / PER_TEST },
    (_, rank) => rank * PER_TEST + 1,
  )

  function faultsFrom(seed: number): string[] {
    const faults: string[] = []
    const random = createRandom(seed)
    let made = 0
    const ids = { ...createIds(), newId: () => `before ${(made += 1)}` }
    const zone = random.pick(ZONES)
    const event = newEvent(random, zone)
    const isLone = random.isTrue(0.1)
    let content: SeriesContent = {
      events: [isLone ? event : withRepeat(event, random, zone)],
      marks: [],
      tasks: [],
    }
    for (let left = random.upTo(4); left > 0; left -= 1)
      content = changeSome(content, random, zone, ids)
    for (let left = FORMS; left >= 0; left -= 1) {
      // Last, so that the forms of a seed stay the ones that they were.
      const input =
        left > 0
          ? inputIn(content, random, zone)
          : movedFirst(content, random, zone, ids)
      if (!input) continue
      const found = faultsOf(input)
      const { error } = readRepeatForm(input)
      count(error ?? (input.open ? found.answers.join() : "new"))
      for (const fault of found.faults)
        faults.push(`seed ${seed}: ${fault}\n${textOf(input)}`)
    }
    return faults
  }

  it.each(firsts)("say the dates that each answer leaves, from %i", (first) => {
    const faults: string[] = []
    for (let seed = first; seed < first + PER_TEST; seed += 1)
      faults.push(...faultsFrom(seed))
    expect(faults.slice(0, 6)).toEqual([])
  })

  it.each(RARE)("say them for a rare series too: %i", (seed) => {
    expect(faultsFrom(seed)).toEqual([])
  })

  it("reach every kind of answer", () => {
    for (const name of [
      "new",
      "all",
      "following",
      "following,all",
      "endBeforeStart",
    ])
      expect(seen[name], name).toBeGreaterThan(20)
  })
})
