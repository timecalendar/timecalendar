import { describe, expect, it } from "vitest"
import {
  dateFormValuesOf,
  datesBetween,
  type EventFormValues,
  type EventTime,
  findDate,
  type FormTime,
  intlClock,
  onDayOf,
  type OpenDate,
  openFormTime,
  planSeriesEdit,
  questionOfSeriesEdit,
  readRepeatForm,
  type SeriesAnswer,
  type SeriesContent,
  type SeriesEdit,
  shownAfter,
  timeOnForm,
  withEndPicked,
  withStartPicked,
} from "../src/events"
import { BASKETS, studentIn } from "./basketDates"
import { createIds, receiveAll } from "./seriesEdits"
import { createRandom, type Random } from "./sync/simulator/script"

// The form shows its days and hours in the zone of the student, and the series counts them in
// its own. The date moves while the form is open. What the form shows is what is saved: a day
// that was typed on it can be the same day in the zone of the series.

const clock = intlClock
const HOUR = 3_600_000
const DAY = 24 * HOUR
const RANGE = { from: new Date("2026-01-01"), to: new Date("2028-01-01") }
type Form = Extract<SeriesEdit, { do: "change" }>["form"]

const [BASKET] = BASKETS.events

/** Every week from this moment on, in the zone of the series. */
function weekly(startsAt: Date, hours: number, zone: string): SeriesContent {
  const from = studentIn(zone).dayOf(startsAt)
  const endsAt = new Date(startsAt.getTime() + hours * HOUR)
  const repeat = { ...BASKET!.repeat, from, until: null, zone }
  const event = { ...BASKET!, time: { startsAt, endsAt }, repeat }
  return { ...BASKETS, events: [event] }
}

function answersTo(content: SeriesContent, open: OpenDate, edit: SeriesEdit) {
  const question = questionOfSeriesEdit({ content, open, edit, clock })
  if (!question) throw new Error("Nothing to ask")
  return question.ask === "choose"
    ? question.answers.map(({ answer }) => answer)
    : [question.answer]
}

function save(
  content: SeriesContent,
  open: OpenDate,
  edit: SeriesEdit,
  answer: SeriesAnswer,
) {
  const input = { content, open, edit, clock }
  const question = questionOfSeriesEdit(input)
  const ids = createIds()
  const plan = question && planSeriesEdit({ ...input, question, answer, ids })
  if (!plan) throw new Error("Not written")
  return { plan, after: receiveAll(content, plan.writes) }
}

const timeOf = (content: SeriesContent, open: OpenDate): EventFormValues => {
  const date = findDate(content, open, clock)
  if (!date) throw new Error("No such date")
  return dateFormValuesOf(date)
}

const textIn =
  (zone: string) =>
  ({ startsAt, endsAt }: EventTime) =>
    [startsAt, endsAt]
      .map((moment) =>
        new Intl.DateTimeFormat("sv-SE", {
          timeZone: zone,
          dateStyle: "short",
          timeStyle: "short",
        }).format(moment),
      )
      .join(" > ")

/** The form of a date as a phone holds it. */
function openForm(first: EventFormValues, zone: string) {
  const formClock = { zone, clock }
  let form: FormTime = openFormTime(first)
  return {
    pick(name: "start" | "end", moment: Date, on: Date) {
      const pick = name === "start" ? withStartPicked : withEndPicked
      form = pick(form, moment, on, formClock)
    },
    shows: (on: Date) => timeOnForm(form, on, formClock),
    /** What it gives to be saved, while its date is on the day of this moment. */
    read(on: Date): Form {
      const { replacedDay } = form
      const day = replacedDay ? new Date(`${replacedDay}T12:00Z`) : on
      const opened = onDayOf(first, noonIn(zone, day, replacedDay), formClock)
      const time = timeOnForm(form, on, formClock)
      return { opened, saved: { ...opened, ...time }, zone }
    },
  }
}

/** A moment of this day in the zone: noon in UTC is on another one in some. */
function noonIn(zone: string, near: Date, day: string | null) {
  if (day === null) return near
  const { dayOf } = studentIn(zone)
  const found = [0, -1, 1].map((n) => new Date(near.getTime() + (n * DAY) / 2))
  return found.find((moment) => dayOf(moment) === day)!
}

/** The open date where each answer puts it, and what the plan says of it. */
function savedBy(
  content: SeriesContent,
  open: OpenDate,
  edit: SeriesEdit,
  answer: SeriesAnswer,
) {
  const { plan, after } = save(content, open, edit, answer)
  expect(shownAfter(after, plan, clock)?.shownAt).toEqual(plan.startsAt)
  const at = plan.startsAt!.getTime()
  const date = datesBetween(after, RANGE, clock).find(
    ({ event, startsAt }) =>
      event.id === plan.event && startsAt.getTime() === at,
  )
  return { plan, after, time: date! }
}

/** The zone of the series. */
const zoneOf = ({ events }: SeriesContent) =>
  (events[0]!.repeat as { zone: string }).zone

/** Another device moves the date, or all of them. */
function moveBy(
  content: SeriesContent,
  open: OpenDate,
  ms: number,
  answer: SeriesAnswer,
) {
  const opened = timeOf(content, open)
  const moved = (moment: Date) => new Date(moment.getTime() + ms)
  const saved = {
    ...opened,
    startsAt: moved(opened.startsAt),
    endsAt: moved(opened.endsAt),
  }
  const form = { opened, saved, zone: zoneOf(content) }
  return save(content, open, { do: "change", form }, answer)
}

describe("a form in Tokyo, on a series of Paris", () => {
  const ZONE = "Asia/Tokyo"
  const text = textIn(ZONE)
  /** Saturday 24 October at 00:30 there, and still Friday in Paris. */
  const NIGHTS = weekly(new Date("2026-10-09T15:30Z"), 1.5, "Europe/Paris")
  const open = { event: "basket", day: "2026-10-23" }
  const at = (day: number, hour: string) =>
    new Date(`2026-10-${day}T${hour}:00+09:00`)
  const first = timeOf(NIGHTS, open)

  /** Picks a start, and then the dates all go a week earlier elsewhere. */
  function pickThenMove(picked: Date) {
    const form = openForm(first, ZONE)
    form.pick("start", picked, first.startsAt)
    const { after: content } = moveBy(NIGHTS, open, -7 * DAY, "all")
    const now = timeOf(content, open).startsAt
    return { form: form.read(now), content }
  }

  it("opens on the 24th", () =>
    expect(text(first)).toBe("2026-10-24 00:30 > 2026-10-24 02:00"))

  it.each<[string, Date, string]>([
    [
      "the day before, which is the same one in Paris",
      at(23, "23:00"),
      "2026-10-23 23:00 > 2026-10-24 00:30",
    ],
    [
      "an hour of the same day, which is the next one in Paris",
      at(24, "09:00"),
      "2026-10-17 09:00 > 2026-10-17 10:30",
    ],
    ["a day alone", at(26, "00:30"), "2026-10-26 00:30 > 2026-10-26 02:00"],
  ])("saves what it shows: %s", (_, picked, expected) => {
    const { form, content } = pickThenMove(picked)
    expect(text(form.saved)).toBe(expected)
    const edit: SeriesEdit = { do: "change", form }
    const answers = answersTo(content, open, edit)
    expect(answers).toEqual(["this", "following", "all"])
    for (const answer of answers)
      expect(text(savedBy(content, open, edit, answer).time), answer).toBe(
        expected,
      )
  })

  it("says the same day under the repetition", () => {
    const { form, content } = pickThenMove(at(23, "23:00"))
    const said = readRepeatForm({
      content,
      open,
      form,
      repeat: { choice: { unit: "week", every: 2, weekdays: null } },
      zone: ZONE,
      clock,
    })
    expect(said.start).toBe("2026-10-23")
    expect(said.next[0]).toEqual(at(23, "23:00"))
    const edit: SeriesEdit = { do: "change", form, repeat: said.edit! }
    for (const answer of answersTo(content, open, edit))
      expect(savedBy(content, open, edit, answer).time.startsAt).toEqual(
        said.next[0],
      )
  })

  it("says that day also under a repetition that nobody changed", () => {
    const { form, content } = pickThenMove(at(23, "23:00"))
    const { opened, saved } = form
    const said = readRepeatForm({
      content,
      open,
      form: { opened, saved },
      repeat: {},
      zone: ZONE,
      clock,
    })
    expect(said.start).toBe("2026-10-23")
    expect(said.next[0]).toEqual(at(23, "23:00"))
  })

  it("puts the hour of now on the day that was typed", () => {
    const form = openForm(first, ZONE)
    form.pick("start", at(26, "00:30"), first.startsAt)
    // 10:00 there, and 03:00 on the next day in Paris.
    const { after: content } = moveBy(NIGHTS, open, 9.5 * HOUR, "all")
    const edit: SeriesEdit = {
      do: "change",
      form: form.read(timeOf(content, open).startsAt),
    }
    for (const answer of answersTo(content, open, edit))
      expect(text(savedBy(content, open, edit, answer).time), answer).toBe(
        "2026-10-26 10:00 > 2026-10-26 11:30",
      )
  })
})

const ZONES = [
  "Europe/Paris",
  "UTC",
  "Asia/Tokyo",
  "America/New_York",
  "Pacific/Kiritimati",
  "Pacific/Pago_Pago",
  "America/St_Johns",
]
const SEEDS = 600
const PER_TEST = 100

const instantIn = (zone: string) => {
  const { dayOf } = studentIn(zone)
  const hourOf = (moment: Date) =>
    textIn(zone)({ startsAt: moment, endsAt: moment }).slice(11, 16)
  return { dayOf, hourOf }
}

/** One form: picks and moves in any order, and then each answer that is offered. */
function play(random: Random, isMoved: boolean) {
  const [series, zone] = [random.pick(ZONES), random.pick(ZONES)]
  const start = Date.UTC(2026, random.pick([1, 5, 9]), 1 + random.upTo(27))
  const hours = random.pick([0.75, 1.5, 3, 9])
  let content = weekly(
    new Date(start + random.upTo(47) * 0.5 * HOUR),
    hours,
    series,
  )
  const from = content.events[0]!.time.startsAt.getTime()
  const day = studentIn(series).dayOf(
    new Date(from + (1 + random.upTo(6)) * 7 * DAY + 1),
  )
  let open: OpenDate = { event: "basket", day }
  if (!findDate(content, open, clock)) return null
  if (random.isTrue(0.4)) {
    const { plan, after } = moveBy(
      content,
      open,
      random.pick([24, 26]) * HOUR,
      "this",
    )
    content = after
    open = { event: plan.event!, day }
  }
  const first = timeOf(content, open)
  const form = openForm(first, zone)
  const now = () => timeOf(content, open)
  const log = [`${series} seen in ${zone}: ${textIn(zone)(first)}`]
  const steps = 1 + random.upTo(3)
  let isTyped = false
  for (let step = 0; step <= steps; step += 1) {
    if (isMoved && (step === steps || random.isTrue(0.25))) {
      const ms = (random.upTo(28) - 14) * DAY + (random.isTrue(0.25) ? HOUR : 0)
      const isOwn = open.event !== "basket"
      const { plan, after } = moveBy(content, open, ms, isOwn ? "this" : "all")
      content = after
      open = { event: plan.event ?? open.event, day }
      log.push(`moved to ${textIn(zone)(now())}`)
      continue
    }
    const on = now().startsAt
    const shown = form.shows(on)
    const name = random.isTrue(0.7) ? "start" : "end"
    const old = name === "start" ? shown.startsAt : shown.endsAt
    const by = random.pick([-26, -24, -1.5, 1.5, 7, 16, 24, 48]) * HOUR
    const picked = new Date(old.getTime() + by)
    if (name === "end" && picked <= shown.startsAt) continue
    form.pick(name, picked, on)
    isTyped = true
    log.push(
      `${name} ${textIn(zone)({ startsAt: picked, endsAt: picked }).slice(0, 16)}`,
    )
  }
  if (!isTyped) return null
  const read = form.read(now().startsAt)
  return { content, open, first, now: now(), form: read, zone, log }
}

describe("random picks and moves, in two zones", () => {
  const seeds = Array.from({ length: SEEDS / PER_TEST }, (_, n) => n * PER_TEST)
  it.each(seeds)("saves what the form shows, from seed %i", (seed) => {
    let strict = 0
    for (let n = seed; n < seed + PER_TEST; n += 1) {
      const played = play(createRandom(n), true)
      if (!played) continue
      const { content, open, first, now, form, zone, log } = played
      const { opened, saved } = form
      if (saved.endsAt <= saved.startsAt) continue
      const { dayOf, hourOf } = instantIn(zone)
      const isSame = (["startsAt", "endsAt"] as const).every(
        (name) => hourOf(now[name]) === hourOf(first[name]),
      )
      if (isSame) strict += 1
      const edit: SeriesEdit = { do: "change", form }
      const say = textIn(zone)
      for (const answer of answersTo(content, open, edit)) {
        const { time } = savedBy(content, open, edit, answer)
        const story = [
          ...log,
          `${answer}: form ${say(saved)}, saved ${say(time)}`,
        ].join("\n")
        if (isSame) expect(say(time), story).toBe(say(saved))
        expect(dayOf(time.startsAt), story).toBe(dayOf(saved.startsAt))
        const isStartTyped = hourOf(opened.startsAt) !== hourOf(saved.startsAt)
        if (isStartTyped) expect(time.startsAt, story).toEqual(saved.startsAt)
      }
    }
    expect(strict).toBeGreaterThan(PER_TEST / 3)
  })

  it.each(seeds)("reads no zone without a move, from seed %i", (seed) => {
    for (let n = seed; n < seed + PER_TEST; n += 1) {
      const played = play(createRandom(n), false)
      if (!played) continue
      const { content, open, form, log } = played
      if (form.saved.endsAt <= form.saved.startsAt) continue
      const edit: SeriesEdit = { do: "change", form }
      const plain = { ...edit, form: { ...form, zone: zoneOf(content) } }
      for (const answer of answersTo(content, open, edit))
        expect(save(content, open, edit, answer).plan, log.join("\n")).toEqual(
          save(content, open, plain, answer).plan,
        )
    }
  })
})
