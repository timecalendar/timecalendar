import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { onDayOf } from "@timecalendar/client-core/events"
import { browserClock } from "../../business/dateHelpers"
import {
  type EventTimeFields,
  fieldsOf,
  hasEndDate,
  withDayTyped,
  withEndDateToggled,
  withEndText,
  withFieldLeft,
  withStartText,
  withTimeNow,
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

/** Typed while the event is on the 16th, or on another day. */
const day =
  (date: number, eventDay = 16): Step =>
  (fields) =>
    withDayTyped(fields, `2026-10-${date}`, `2026-10-${eventDay}`)
/** The day is cleared. */
const day0: Step = (fields) => withDayTyped(fields, "", "2026-10-16")
/** Another device, or an undo, moves the event, which keeps its hours. */
const movedTo =
  (eventDay: Date): Step =>
  (fields) =>
    withTimeNow(fields, onDayOf(fields.first, eventDay, browserClock))
const moved = (eventDay: number) => movedTo(new Date(2026, 9, eventDay, 12))
/** Another device gives these hours to the event, on a day of October. */
const now =
  (from: [number, number], to: [number, number]): Step =>
  (fields) =>
    withTimeNow(fields, { startsAt: at(...from), endsAt: at(...to) })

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

describe("an event that goes to another day while its form is open", () => {
  it.each<[string, Step[], string]>([
    ["nothing typed: it follows", [moved(9)], "09 18:00 > 11 16:00"],
    [
      "nothing typed, there and back",
      [moved(9), moved(16)],
      "16 18:00 > 18 16:00",
    ],
    [
      "the hour of the end half typed: its date follows",
      [noEnd, moved(9)],
      "09 18:00 > 11 --",
    ],
    [
      "then typed whole",
      [noEnd, moved(9), end("20:00")],
      "09 18:00 > 11 20:00",
    ],
    [
      "the hour of the start half typed",
      [noStart("time"), moved(9)],
      "09 -- > 11 16:00",
    ],
    [
      "then typed whole: the event keeps its duration",
      [noStart("time"), moved(9), start("20:00")],
      "09 20:00 > 11 18:00",
    ],
    [
      "both hours half typed",
      [noStart("time"), noEnd, moved(9)],
      "09 -- > 11 --",
    ],
    ["a wrong end: it follows", [toggle, moved(9)], "09 18:00 > 16:00"],
    [
      "the date of the end typed: it stays",
      [end("2026-10-20"), moved(15)],
      "15 18:00 > 20 16:00",
    ],
    [
      "then another start: the event keeps the duration on screen",
      [end("2026-10-20"), moved(15), start("20:00")],
      "15 20:00 > 20 18:00",
    ],
    [
      "the date of the end typed, and its hour half typed",
      [end("2026-10-20"), noEnd, moved(15)],
      "15 18:00 > 20 --",
    ],
    [
      "the date of the end emptied: it stays empty",
      [end(""), moved(9)],
      "09 18:00 > -- 16:00",
    ],
    [
      "the date of the end typed back: it follows",
      [end("2026-10-20"), end("2026-10-18"), moved(9)],
      "09 18:00 > 11 16:00",
    ],
    [
      "the date of the end typed, then closed: it follows",
      [end("2026-10-20"), toggle, moved(9)],
      "09 18:00 > 16:00",
    ],
    [
      "the date of the end typed, closed and opened again: it stays",
      [end("2026-10-20"), toggle, toggle, moved(15)],
      "15 18:00 > 20 16:00",
    ],
    [
      "closed, then open again on its new day",
      [toggle, moved(9), toggle],
      "09 18:00 > 10 16:00",
    ],
    ["its day typed: it stays", [day(17), moved(9)], "17 18:00 > 19 16:00"],
    [
      "its day typed, the event there and back",
      [day(17), moved(17), moved(16)],
      "17 18:00 > 19 16:00",
    ],
    [
      "another day typed, then the one where the event came: it stays",
      [day(17), moved(17), day(18, 17), day(17, 17), moved(9)],
      "17 18:00 > 19 16:00",
    ],
    [
      "the date of the end typed while the start is on another day",
      [day(17), end("2026-10-21"), day(16), moved(15)],
      "15 18:00 > 20 16:00",
    ],
    [
      "its day half typed: it stays half typed",
      [(fields) => withDayTyped(fields, "", "2026-10-16"), moved(9)],
      "-- 18:00 > 18 16:00",
    ],
    [
      "its day typed back: it follows",
      [day(17), day(16), moved(9)],
      "09 18:00 > 11 16:00",
    ],
    [
      "its first day typed back, and the event on another one: it stays",
      [day(17), day(16, 17), moved(9)],
      "16 18:00 > 18 16:00",
    ],
    [
      "that other day typed at last: it follows",
      [day(17), day(16, 17), day(17, 17), moved(9)],
      "09 18:00 > 11 16:00",
    ],
  ])("%s", (_, steps, expected) => {
    expect(after(twoDays(), steps)).toBe(expected)
  })

  it("keeps on another day the duration that is typed on", () => {
    // The "2" of "20".
    const steps = [start("02:00"), moved(19), start("20:00")]
    expect(after(oneDay(), steps)).toBe("19 20:00 > 21:00")
  })

  it("has the duration on screen when its start is typed on that day", () => {
    const night = fieldsOf({ startsAt: at(17, 23), endsAt: at(18, 7) })
    // Nine hours, with the one that comes twice.
    expect(after(night, [moved(24), start("22:00")])).toBe(
      "24 22:00 > 25 06:00",
    )
  })

  it("keeps its duration when its hours would end before the start", () => {
    // Half an hour, to the second 02:15.
    const short = fieldsOf({
      startsAt: new Date("2026-10-25T00:45:00Z"),
      endsAt: new Date("2026-10-25T01:15:00Z"),
    })
    expect(after(short, [moved(26)])).toBe("26 02:45 > 03:15")
  })

  it("keeps the duration when the start is typed and the end comes on a second hour", () => {
    // From 01:30 to the first 02:30.
    const night = fieldsOf({
      startsAt: new Date("2026-10-24T23:30:00Z"),
      endsAt: new Date("2026-10-25T00:30:00Z"),
    })
    expect(after(night, [start("02:15"), moved(26)])).toBe("26 02:15 > 03:15")
  })

  it("keeps both hours of a night that goes to the change of hour", () => {
    const night = fieldsOf({ startsAt: at(17, 23), endsAt: at(18, 7) })
    expect(after(night, [moved(24)])).toBe("24 23:00 > 25 07:00")
    expect(after(night, [noEnd, moved(24), end("07:00")])).toBe(
      "24 23:00 > 25 07:00",
    )
  })
})

const later = now([16, 20], [16, 22])

describe("an end that was typed, when the event changes while the day is missing", () => {
  it.each<[string, Step[], string]>([
    [
      "it stays where it is once the day is back",
      [end("23:00"), day0, later, day(16)],
      "16 20:00 > 23:00",
    ],
    [
      "the same on the night after",
      [end("02:00"), toggle, day0, later, day(16)],
      "16 20:00 > 17 02:00",
    ],
    [
      "the same, and then another day",
      [end("23:00"), day0, later, day(17)],
      "17 20:00 > 23:00",
    ],
    [
      "the same, and the event goes to another day",
      [end("23:00"), day0, now([19, 20], [19, 22]), day(19, 19)],
      "19 20:00 > 23:00",
    ],
    [
      "the same, and the event starts after the end that was typed",
      [end("19:30"), day0, later, day(16)],
      "16 20:00 > 19:30",
    ],
    [
      "typed while the day is missing, it stays when a start is typed too",
      [day0, end("23:00"), now([16, 18], [16, 20]), start("20:00"), day(16)],
      "16 20:00 > 23:00",
    ],
    [
      "its date typed while the day is missing, it stays with another day",
      [toggle, day0, end("2026-10-20"), now([16, 18], [16, 20]), day(17)],
      "17 18:00 > 20 19:00",
    ],
  ])("%s", (_, steps, expected) => {
    expect(after(oneDay(), steps)).toBe(expected)
  })
})

describe("an event that gets other hours while its form is open", () => {
  it.each<[string, Step[], string]>([
    ["nothing typed: it follows", [later], "16 20:00 > 22:00"],
    [
      "nothing typed, on another day",
      [now([19, 20], [19, 22])],
      "19 20:00 > 22:00",
    ],
    [
      "nothing typed, over midnight, then on one day again",
      [now([19, 23], [20, 1]), later],
      "16 20:00 > 22:00",
    ],
    [
      "a start typed: it stays, with the duration of now",
      [start("10:00"), leave, later],
      "16 10:00 > 12:00",
    ],
    [
      "the same, then another start",
      [start("10:00"), leave, later, start("11:00")],
      "16 11:00 > 13:00",
    ],
    [
      "a start typed, and the event on another day",
      [start("10:00"), leave, now([19, 20], [19, 22])],
      "19 10:00 > 12:00",
    ],
    [
      "an end typed: it stays, and the start follows",
      [end("23:00"), later],
      "16 20:00 > 23:00",
    ],
    [
      "an end typed, and the event on another day",
      [end("23:00"), now([19, 20], [19, 22])],
      "19 20:00 > 23:00",
    ],
    [
      "an end typed that is before the start of now: it stays",
      [end("19:30"), later],
      "16 20:00 > 19:30",
    ],
    [
      "both typed: they stay",
      [start("10:00"), end("10:30"), later],
      "16 10:00 > 10:30",
    ],
    [
      "both typed back: they follow",
      [start("10:00"), end("10:30"), end("11:00"), start("18:00"), later],
      "16 20:00 > 22:00",
    ],
    [
      "its day typed: it stays, with the hours of now",
      [day(17), later],
      "17 20:00 > 22:00",
    ],
    [
      "its day and its end typed: they stay",
      [day(17), end("23:00"), later],
      "17 20:00 > 23:00",
    ],
    [
      "its day half typed: the hours follow",
      [(fields) => withDayTyped(fields, "", "2026-10-16"), later],
      "-- 20:00 > 22:00",
    ],
    [
      "the hour of the start half typed: it stays half typed",
      [noStart("time"), later],
      "16 -- > 22:00",
    ],
    [
      "then typed whole: the event keeps the duration of now",
      [noStart("time"), later, start("10:00")],
      "16 10:00 > 12:00",
    ],
    [
      "the hour of the end half typed: it stays half typed",
      [noEnd, later],
      "16 20:00 > --",
    ],
    [
      "the date of the end typed: it stays",
      [toggle, end("2026-10-18"), later],
      "16 20:00 > 18 19:00",
    ],
    [
      "the second date open: it stays open, with the end that it had",
      [toggle, later],
      "16 20:00 > 17 19:00",
    ],
    [
      "the second date opened and closed: it follows",
      [toggle, toggle, later],
      "16 20:00 > 22:00",
    ],
    [
      "an hour typed, and the event comes to it and leaves",
      [start("20:00"), later, now([16, 8], [16, 9])],
      "16 20:00 > 21:00",
    ],
    [
      "an hour typed while the day is missing: it stays once the day is back",
      [day0, start("10:00"), day(16), later],
      "16 10:00 > 12:00",
    ],
    [
      "the same, and the event changes before the day is back",
      [day0, start("10:00"), later, day(16)],
      "16 10:00 > 12:00",
    ],
    [
      "the same, and only the day of the event changes",
      [day0, start("10:00"), day(16), moved(19)],
      "19 10:00 > 11:00",
    ],
    [
      "both hours typed while the day is missing: they stay",
      [day0, start("10:00"), end("13:00"), day(16), later],
      "16 10:00 > 13:00",
    ],
    [
      "an hour typed while the day is missing, and typed back: it follows",
      [day0, start("10:00"), start("18:00"), day(16), later],
      "16 20:00 > 22:00",
    ],
    [
      "an hour typed while the day is missing, then another day",
      [day0, start("10:00"), day(17), later],
      "17 10:00 > 12:00",
    ],
    [
      "an hour typed beside the hours of now, which change again",
      [later, end("23:00"), now([16, 8], [16, 9])],
      "16 08:00 > 23:00",
    ],
  ])("%s", (_, steps, expected) => {
    expect(after(oneDay(), steps)).toBe(expected)
  })
})

// No 02:15 on Sunday 28 March 2027: the clocks go from 02:00 to 03:00.
describe("an hour that a day does not have", () => {
  const friday = () =>
    fieldsOf({
      startsAt: new Date(2027, 2, 26, 2, 15),
      endsAt: new Date(2027, 2, 26, 3, 45),
    })
  const typedDay =
    (day: number): Step =>
    (fields) =>
      withDayTyped(fields, `2027-03-${day}`, "2027-03-26")
  const movedIn = (day: number) => movedTo(new Date(2027, 2, day, 12))

  it.each<[string, Step[], string]>([
    ["typed: the next one shows", [typedDay(28)], "28 03:15 > 04:45"],
    [
      "typed on the way to another: it is there again",
      [typedDay(27), typedDay(28), typedDay(29)],
      "29 02:15 > 03:45",
    ],
    [
      "the same, the field left between",
      [typedDay(28), leave, typedDay(29)],
      "29 02:15 > 03:45",
    ],
    [
      "typed, then another hour",
      [typedDay(28), start("04:00"), typedDay(29)],
      "29 04:00 > 05:30",
    ],
    [
      "typed on the way back to its own",
      [typedDay(28), typedDay(26)],
      "26 02:15 > 03:45",
    ],
    [
      "where the event goes, then to another",
      [movedIn(28), movedIn(29)],
      "29 02:15 > 03:45",
    ],
    [
      "where the event goes, and an end typed there",
      [movedIn(28), end("05:00"), movedIn(29)],
      "29 02:15 > 05:00",
    ],
    [
      "the same, then another start: the event keeps the duration on screen",
      [movedIn(28), end("05:00"), movedIn(29), start("04:15")],
      "29 04:15 > 07:00",
    ],
    [
      "where the event goes, after a start that this day shows for it too",
      [start("03:15"), leave, movedIn(28), end("05:00"), leave, movedIn(29)],
      "29 03:15 > 05:00",
    ],
    [
      "typed as another start, where the event goes, and an end typed there",
      [start("02:45"), leave, movedIn(28), end("05:00"), leave, movedIn(29)],
      "29 02:45 > 05:00",
    ],
    [
      "typed as another start, then a day typed over the one that skips it: what was on screen",
      [
        start("02:45"),
        leave,
        movedIn(28),
        (fields) => withDayTyped(fields, "2027-03-30", "2027-03-28"),
      ],
      "30 03:45 > 04:15",
    ],
    [
      "where the event goes, its fields left there, and another start later",
      [movedIn(28), leave, movedIn(29), leave, start("10:00")],
      "29 10:00 > 11:30",
    ],
    [
      "the same, with the hour of the end half typed",
      [movedIn(28), noEnd, movedIn(29)],
      "29 02:15 > --",
    ],
    [
      "the same, with the hour of the start half typed",
      [movedIn(28), noStart("time"), movedIn(29), start("10:00")],
      "29 10:00 > 11:30",
    ],
  ])("%s", (_, steps, expected) => {
    expect(after(friday(), steps)).toBe(expected)
  })
})
