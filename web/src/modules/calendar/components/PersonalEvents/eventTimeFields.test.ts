import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import {
  type EventTimeFields,
  fieldsOf,
  hasEndDate,
  withEndDateToggled,
  withEndText,
  withFieldLeft,
  withStartText,
} from "./eventTimeFields"

// What the end becomes when the start changes. Every line opens the event of a
// Friday, 16 October 2026 from 18:00 to 19:00, or to 16:00 two days after.

type Step = (fields: EventTimeFields) => EventTimeFields

const start =
  (...texts: string[]): Step =>
  (fields) =>
    texts.reduce(
      (now, text) =>
        withStartText(
          now,
          text.includes(":") ? { time: text } : { date: text },
        ),
      fields,
    )
const noStart =
  (field: "date" | "time"): Step =>
  (fields) =>
    withStartText(fields, { [field]: "" })
const end =
  (text: string): Step =>
  (fields) =>
    withEndText(fields, text.includes(":") ? { time: text } : { date: text })
const noEnd: Step = (fields) => withEndText(fields, { time: "" })
const toggle: Step = withEndDateToggled
/** The focus goes to another field. */
const leave: Step = withFieldLeft

const at = (day: number, hours: number) => new Date(2026, 9, day, hours)
const oneDay = () => fieldsOf({ startsAt: at(16, 18), endsAt: at(16, 19) })
const twoDays = () => fieldsOf({ startsAt: at(16, 18), endsAt: at(18, 16) })

/** "16 18:00 > 19:00", and "16 18:00 > 18 16:00" with a second date. */
function shown(fields: EventTimeFields) {
  const { start: first, end: last } = fields
  const text = ({ date, time }: { date: string; time: string }) =>
    `${date.slice(8) || "--"} ${time || "--"}`
  return `${text(first.text)} > ${hasEndDate(fields) ? text(last.text) : last.text.time || "--"}`
}
const after = (fields: EventTimeFields, steps: readonly Step[]) =>
  shown(steps.reduce((now, step) => step(now), fields))

beforeEach(() => vi.stubEnv("TZ", "Europe/Paris"))
afterEach(() => vi.unstubAllEnvs())

describe("one date for the start and the end", () => {
  it.each<[string, Step[], string]>([
    [
      "right: it follows by its duration",
      [start("2026-10-19", "20:00")],
      "19 20:00 > 21:00",
    ],
    [
      "right, over midnight: the second date comes",
      [start("23:30")],
      "16 23:30 > 17 00:30",
    ],
    [
      "right, back before midnight: the second date goes",
      [start("23:30", "20:00")],
      "16 20:00 > 21:00",
    ],
    [
      "wrong: it stays, on the day of the start",
      [end("17:00"), start("2026-10-19", "20:00")],
      "19 20:00 > 17:00",
    ],
    [
      "wrong, and the hour of the start typed digit by digit",
      [end("17:00"), start("01:00", "16:00")],
      "16 16:00 > 17:00",
    ],
    [
      "incomplete: it stays, on the day of the start",
      [noEnd, start("2026-10-19"), end("19:00")],
      "19 18:00 > 19:00",
    ],
    [
      "right, while the start is incomplete: it has the day of the start",
      [noStart("time"), start("2026-10-19")],
      "19 -- > 19:00",
    ],
    [
      "right, once the start is whole again: it follows from the last whole one",
      [noStart("time"), start("2026-10-19", "02:00", "20:00")],
      "19 20:00 > 21:00",
    ],
    [
      "wrong, once the start is whole again: it stays",
      [end("17:00"), noStart("time"), start("2026-10-19", "20:00")],
      "19 20:00 > 17:00",
    ],
    [
      "set while the start is incomplete: it stays as typed",
      [noStart("time"), end("22:00"), start("2026-10-19", "02:00", "20:00")],
      "19 20:00 > 22:00",
    ],
    [
      "set wrong while the start is incomplete: it stays as typed",
      [noStart("time"), end("17:00"), start("02:00", "20:00")],
      "16 20:00 > 17:00",
    ],
    [
      "set while the start is incomplete, then a new day: it follows again",
      [
        noStart("time"),
        end("22:00"),
        start("20:00"),
        leave,
        start("2026-10-19"),
        leave,
        start("21:00"),
      ],
      "19 21:00 > 23:00",
    ],
    [
      "the second date opens the day after the one in the field",
      [noStart("time"), start("2026-10-19"), toggle],
      "19 -- > 20 19:00",
    ],
    [
      "the second date opens the day after the last one, while the date is empty",
      [noStart("date"), toggle],
      "-- 18:00 > 17 19:00",
    ],
    [
      "the date of the end picked while the hour of the start is missing",
      [
        noStart("time"),
        start("2026-10-19"),
        toggle,
        end("2026-10-20"),
        start("01:00", "18:00"),
      ],
      "19 18:00 > 20 19:00",
    ],
  ])("%s", (_, steps, expected) => {
    expect(after(oneDay(), steps)).toBe(expected)
  })
})

describe("the date of the end on screen", () => {
  it.each<[string, Step[], string]>([
    [
      "right: it follows by its duration",
      [start("2026-10-19")],
      "19 18:00 > 21 16:00",
    ],
    [
      "wrong: it stays",
      [end("2026-10-16"), start("2026-10-15")],
      "15 18:00 > 16 16:00",
    ],
    [
      "wrong, and the day of the start typed digit by digit",
      [end("2026-10-16"), start("2026-10-01", "2026-10-15")],
      "15 18:00 > 16 16:00",
    ],
    [
      "wrong, on the day where the start goes: it stays on screen",
      [end("2026-10-14"), start("2026-10-14")],
      "14 18:00 > 14 16:00",
    ],
    [
      "incomplete: it stays",
      [noEnd, start("2026-10-17"), end("16:00")],
      "17 18:00 > 18 16:00",
    ],
    [
      "right, while the start is incomplete: it stays, also on the same day",
      [noStart("time"), start("2026-10-18")],
      "18 -- > 18 16:00",
    ],
    [
      "right, once the start is whole again: it follows from the last whole one",
      [noStart("time"), start("2026-10-18", "18:00")],
      "18 18:00 > 20 16:00",
    ],
    [
      "wrong, once the start is whole again: it stays",
      [end("2026-10-16"), noStart("time"), start("20:00")],
      "16 20:00 > 16 16:00",
    ],
    [
      "set while the start is incomplete: it stays as typed",
      [noStart("time"), end("2026-10-20"), start("2026-10-19", "20:00")],
      "19 20:00 > 20 16:00",
    ],
    [
      "set wrong while the start is incomplete: it stays as typed",
      [noStart("date"), end("2026-10-15"), start("2026-10-17")],
      "17 18:00 > 15 16:00",
    ],
    [
      "closed while the date of the start is half typed: the day that is typed",
      [start("0202-10-16"), toggle, start("2026-10-20")],
      "20 18:00 > 16:00",
    ],
    [
      "closed and opened again: what was there",
      [toggle, toggle, start("2026-10-19")],
      "19 18:00 > 21 16:00",
    ],
  ])("%s", (_, steps, expected) => {
    expect(after(twoDays(), steps)).toBe(expected)
  })
})

// The end keeps the duration that the event has when a field is left.
describe("a start typed several times", () => {
  it.each<[string, Step[], string]>([
    [
      "an end typed wrong, then an hour typed digit by digit",
      [end("17:00"), start("01:00", "16:00")],
      "16 16:00 > 17:00",
    ],
    [
      "the same, then another hour",
      [end("17:00"), start("01:00", "16:00"), leave, start("17:00")],
      "16 17:00 > 18:00",
    ],
    [
      "an end on another day, set while the hour is missing",
      [
        noStart("time"),
        leave,
        start("2026-10-19"),
        leave,
        toggle,
        end("2026-10-20"),
        leave,
        start("18:00"),
      ],
      "19 18:00 > 20 19:00",
    ],
    [
      "an end set while the hour is missing, then the hour twice",
      [
        noStart("time"),
        leave,
        end("22:00"),
        leave,
        start("20:00"),
        leave,
        start("21:00"),
      ],
      "16 21:00 > 23:00",
    ],
    [
      "the same, without leaving the hour between",
      [noStart("time"), leave, end("22:00"), leave, start("20:00", "21:00")],
      "16 21:00 > 22:00",
    ],
    ["twice in one go", [start("02:00", "20:00", "21:00")], "16 21:00 > 22:00"],
    [
      "twice, the field left between",
      [start("02:00", "20:00"), leave, start("21:00")],
      "16 21:00 > 22:00",
    ],
    [
      "the end changed between",
      [start("20:00"), leave, end("22:00"), leave, start("01:00", "15:00")],
      "16 15:00 > 17:00",
    ],
    [
      "the second date opened between",
      [start("20:00"), leave, toggle, start("21:00")],
      "16 21:00 > 17 22:00",
    ],
    [
      "the second date opened and closed between",
      [start("20:00"), leave, toggle, toggle, start("21:00")],
      "16 21:00 > 22:00",
    ],
    [
      "the arrow held up to midnight",
      [start("19:00", "20:00", "21:00", "22:00", "23:00")],
      "16 23:00 > 17 00:00",
    ],
    [
      "and past midnight",
      [start("19:00", "20:00", "21:00", "22:00", "23:00", "00:00")],
      "16 00:00 > 01:00",
    ],
    [
      "the arrow held down to before a wrong end",
      [end("17:00"), leave, start("17:00", "16:00", "15:00")],
      "16 15:00 > 17:00",
    ],
    [
      "and once more later",
      [
        end("17:00"),
        leave,
        start("17:00", "16:00", "15:00"),
        leave,
        start("16:00"),
      ],
      "16 16:00 > 18:00",
    ],
    ["an hour picked in its list", [start("20:00")], "16 20:00 > 21:00"],
    [
      "an hour left empty, then another day",
      [noStart("time"), leave, start("2026-10-19"), leave, start("20:00")],
      "19 20:00 > 21:00",
    ],
    ["an hour left empty", [noStart("time"), leave], "16 -- > 19:00"],
  ])("%s", (_, steps, expected) => {
    expect(after(oneDay(), steps)).toBe(expected)
  })

  it("keeps a wrong end on another day", () => {
    expect(
      after(twoDays(), [
        end("2026-10-16"),
        leave,
        start("2026-10-01", "2026-10-15"),
      ]),
    ).toBe("15 18:00 > 16 16:00")
  })
})
