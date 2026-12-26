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
  type ShownDate,
  type Weekday,
} from "../src/events"
import { faultsOf, isMovedBack } from "./repeatForms"
import { clock, createIds, receiveAll } from "./seriesEdits"
import { createRandom, type Random } from "./sync/simulator/script"

// Random series and random forms, from fixed seeds: for each answer that is offered, the
// number of dates, the last one and the next ones that the form says are those that the
// calendar shows once it is saved. The dates that were moved, deleted or cut were so by
// edits too, as they are in the hands of a student.

const SERIES = 400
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

/** What a student, or two devices at once, did to the series before. */
function changeSome(
  content: SeriesContent,
  random: Random,
  ids: ReturnType<typeof createIds>,
): SeriesContent {
  const rows = rowsOf(content)
  if (rows.length === 0) return content
  const row = random.pick(rows)
  const opened = formOf(row.event, row)
  const edit: SeriesEdit = random.isTrue(0.35)
    ? { do: "delete" }
    : {
        do: "change",
        form: { opened, saved: movedIn(random, row) },
        ...(random.isTrue(0.2) && {
          repeat: { unit: "week", every: 1, weekdays: weekdaysIn(random) },
        }),
      }
  const asked = { content, open: openOf(row), edit, clock }
  const question = questionOfSeriesEdit(asked)
  if (!question) return content
  const answer =
    question.ask === "choose"
      ? random.pick([...question.answers, ...question.answers.slice(0, 1)])
          .answer
      : question.answer
  const plan = planSeriesEdit({ ...asked, question, answer, ids })
  const after = plan ? receiveAll(content, plan.writes) : content
  const own = after.events.find(({ partOf, repeat }) => partOf && !repeat)
  if (!own || random.isTrue(0.85)) return after
  // Another device moved the same date, and both stay.
  const move = (date: Date) => new Date(date.getTime() + DAY_MS)
  const { startsAt, endsAt } = own.time
  const time = { startsAt: move(startsAt), endsAt: move(endsAt) }
  const twin = { ...own, id: ids.newId(), time }
  return { ...after, events: [...after.events, twin] }
}

function choiceIn(random: Random, repeat: Repeat | null): RepeatChoice {
  if (repeat && random.isTrue(0.2)) return choiceOf(repeat)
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
  const saved = random.isTrue(0.4) ? movedIn(random, row) : opened
  const repeat =
    row.event.repeat ??
    content.events.find(
      (one) => one.repeat && familyOf(one) === familyOf(row.event),
    )?.repeat ??
    null
  const isChoice = !repeat || random.isTrue(0.6)
  return {
    content,
    open: isNew ? null : openOf(row),
    form: { opened, saved },
    repeat: {
      ...(isChoice && { choice: choiceIn(random, repeat) }),
      ...(random.isTrue(0.75) && { end: endIn(random, saved.startsAt) }),
    },
    zone,
    clock,
  }
}

const textOf = ({ content, open, form, repeat }: RepeatFormInput) =>
  JSON.stringify({ events: content.events, open, form, repeat })

describe("random forms", () => {
  it("say the dates that each answer leaves in the calendar", () => {
    const faults: string[] = []
    const seen: Record<string, number> = {}
    const count = (name: string) => (seen[name] = (seen[name] ?? 0) + 1)
    for (let seed = 1; seed <= SERIES; seed += 1) {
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
        content = changeSome(content, random, ids)
      for (let left = FORMS; left > 0; left -= 1) {
        const input = inputIn(content, random, zone)
        if (!input) continue
        if (isMovedBack(input)) {
          count("moved back")
          continue
        }
        const found = faultsOf(input)
        const { error } = readRepeatForm(input)
        count(error ?? (input.open ? found.answers.join() : "new"))
        for (const fault of found.faults)
          faults.push(`seed ${seed}: ${fault}\n${textOf(input)}`)
      }
    }
    expect(faults.slice(0, 6)).toEqual([])
    // What the seeds must keep reaching.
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
