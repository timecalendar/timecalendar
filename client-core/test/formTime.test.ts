import { describe, expect, it } from "vitest"
import {
  type EventTime,
  type FormClock,
  type FormTime,
  intlClock,
  openFormTime,
  timeOnForm,
  withEndPicked,
  withStartPicked,
} from "../src/events"

// An open form whose fields give whole moments, while its event goes to other days. The
// website tells the same stories on its fields of text, in `eventTimeFields.test.ts`.

const paris: FormClock = { zone: "Europe/Paris", clock: intlClock }

/** Where the event is, and what the student picks there. */
type Step = { on: string } | { start: string } | { end: string }

/** October is in summer time until the 25th, and March from the 28th on. */
function play(first: EventTime, steps: readonly Step[]): string {
  let form: FormTime = openFormTime(first)
  let eventDay = first.startsAt
  for (const step of steps) {
    if ("on" in step) eventDay = new Date(`${step.on}T12:00Z`)
    else if ("start" in step)
      form = withStartPicked(form, inParis(step.start), eventDay, paris)
    else form = withEndPicked(form, inParis(step.end), eventDay, paris)
  }
  const { startsAt, endsAt } = timeOnForm(form, eventDay, paris)
  return `${textOf(startsAt)} > ${textOf(endsAt)}`
}
/** "2026-10-16 18:00", as a field of the phone reads it. */
function inParis(text: string): Date {
  const shown = new Date(`${text.replace(" ", "T")}Z`)
  const offsets = [2, 1].map((hours) => shown.getTime() - hours * 3_600_000)
  const found = offsets.find((at) => textOf(new Date(at)) === text.slice(5))
  if (found === undefined) throw new Error(`No ${text} in Paris`)
  return new Date(found)
}
/** "10-16 18:00" */
const textOf = (moment: Date) =>
  new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Europe/Paris",
    dateStyle: "short",
    timeStyle: "short",
  })
    .format(moment)
    .slice(5)

const event = (start: string, end: string): EventTime => ({
  startsAt: inParis(start),
  endsAt: inParis(end),
})
const twoDays = event("2026-10-16 18:00", "2026-10-18 16:00")
const on = (day: number) => ({ on: `2026-10-${`${day}`.padStart(2, "0")}` })
const start = (text: string) => ({ start: `2026-10-${text}` })
const end = (text: string) => ({ end: `2026-10-${text}` })

describe("an event that goes to another day while its form is open", () => {
  it.each<[string, Step[], string]>([
    ["nothing typed: it follows", [on(9)], "10-09 18:00 > 10-11 16:00"],
    ["there and back", [on(9), on(16)], "10-16 18:00 > 10-18 16:00"],
    [
      "an hour typed: it goes there too, and the event keeps its duration",
      [start("16 20:00"), on(9)],
      "10-09 20:00 > 10-11 18:00",
    ],
    [
      "an end typed: it goes there too",
      [end("18 17:00"), on(9), on(8)],
      "10-08 18:00 > 10-10 17:00",
    ],
    [
      "an hour typed on that other day",
      [on(9), start("09 20:00"), on(16)],
      "10-16 20:00 > 10-18 18:00",
    ],
    [
      "its day typed: it stays",
      [start("17 18:00"), on(9)],
      "10-17 18:00 > 10-19 16:00",
    ],
    [
      "its day typed, the event there and back",
      [start("17 18:00"), on(17), on(16)],
      "10-17 18:00 > 10-19 16:00",
    ],
    [
      "its day typed back: it follows",
      [start("17 18:00"), start("16 18:00"), on(9)],
      "10-09 18:00 > 10-11 16:00",
    ],
    [
      "its first day typed back, and the event on another one: it stays",
      [start("17 18:00"), on(17), start("16 18:00"), on(9)],
      "10-16 18:00 > 10-18 16:00",
    ],
    [
      "that other day typed at last: it follows",
      [start("17 18:00"), on(17), start("16 18:00"), start("17 18:00"), on(9)],
      "10-09 18:00 > 10-11 16:00",
    ],
    [
      "the day of the end typed: it stays",
      [end("20 16:00"), on(15)],
      "10-15 18:00 > 10-20 16:00",
    ],
    [
      "then another start: the event keeps the duration on screen",
      [end("20 16:00"), on(15), start("15 20:00")],
      "10-15 20:00 > 10-20 18:00",
    ],
    [
      "the day of the end typed back: it follows",
      [end("20 16:00"), end("18 16:00"), on(9)],
      "10-09 18:00 > 10-11 16:00",
    ],
    [
      "the day of the end typed while the start is on another day",
      [start("17 18:00"), end("21 16:00"), start("16 18:00"), on(15)],
      "10-15 18:00 > 10-20 16:00",
    ],
    [
      "a day and an hour picked together",
      [start("17 20:00"), start("16 20:00"), on(9)],
      "10-09 20:00 > 10-11 18:00",
    ],
    [
      "the same moment picked again: nothing is typed",
      [start("16 18:00"), end("18 16:00"), on(9)],
      "10-09 18:00 > 10-11 16:00",
    ],
    [
      "a wrong end, typed on the day of the start: it stays",
      [end("16 17:00"), on(9)],
      "10-09 18:00 > 10-16 17:00",
    ],
  ])("%s", (_, steps, expected) => {
    expect(play(twoDays, steps)).toBe(expected)
  })

  it("keeps an end that is right again after another day was picked", () => {
    const morning = event("2026-10-19 10:30", "2026-10-19 12:00")
    const steps = [end("19 09:00"), start("18 10:30"), start("19 10:30")]
    expect(play(morning, steps)).toBe("10-19 10:30 > 10-20 09:00")
    expect(play(morning, [...steps, on(17)])).toBe("10-17 10:30 > 10-18 09:00")
  })

  it("keeps the duration when the end comes on the second of two hours", () => {
    const night = event("2026-10-25 01:30", "2026-10-25 02:30")
    const steps = [start("25 02:15"), on(26)]
    expect(play(night, steps)).toBe("10-26 02:15 > 10-26 03:15")
  })

  it("keeps the second of two hours when it is picked again", () => {
    const second: EventTime = {
      startsAt: new Date("2026-10-25T01:15:00Z"),
      endsAt: new Date("2026-10-25T03:00:00Z"),
    }
    const form = openFormTime(second)
    const first = new Date("2026-10-25T00:15:00Z")
    const picked = withStartPicked(form, first, second.startsAt, paris)
    expect(picked.left).toEqual(second)
  })

  it("does not take the seconds that a field forgets for another hour", () => {
    const stored: EventTime = {
      startsAt: new Date("2026-10-16T16:00:30Z"),
      endsAt: new Date("2026-10-16T17:00:30Z"),
    }
    const picked = new Date("2026-10-17T16:00:00Z")
    const form = withStartPicked(
      openFormTime(stored),
      picked,
      stored.startsAt,
      paris,
    )
    expect(form.asked).toEqual(stored)
  })
})

// No 02:15 on Sunday 28 March 2027: the clocks go from 02:00 to 03:00.
describe("an hour that a day does not have", () => {
  const friday = event("2027-03-26 02:15", "2027-03-26 03:45")
  const inMarch = (day: number) => ({ on: `2027-03-${day}` })
  const startIn = (text: string) => ({ start: `2027-03-${text}` })
  const endIn = (text: string) => ({ end: `2027-03-${text}` })

  it.each<[string, Step[], string]>([
    [
      "picked: the next one shows",
      [startIn("28 03:15")],
      "03-28 03:15 > 03-28 04:45",
    ],
    [
      "picked on the way to another: it is there again",
      [startIn("28 03:15"), startIn("29 03:15")],
      "03-29 02:15 > 03-29 03:45",
    ],
    [
      "picked, then another hour",
      [startIn("28 03:15"), startIn("28 04:00"), startIn("29 04:00")],
      "03-29 04:00 > 03-29 05:30",
    ],
    [
      "where the event goes, then to another",
      [inMarch(28), inMarch(29)],
      "03-29 02:15 > 03-29 03:45",
    ],
    [
      "where the event goes, and an end picked there",
      [inMarch(28), endIn("28 05:00"), inMarch(29)],
      "03-29 02:15 > 03-29 05:00",
    ],
    [
      "where the event goes, after a start that this day shows for it too",
      [startIn("26 03:15"), inMarch(28), endIn("28 05:00"), inMarch(29)],
      "03-29 03:15 > 03-29 05:00",
    ],
    [
      "where the event goes, and another start later",
      [inMarch(28), inMarch(29), startIn("29 10:00")],
      "03-29 10:00 > 03-29 11:30",
    ],
  ])("%s", (_, steps, expected) => {
    expect(play(friday, steps)).toBe(expected)
  })
})
