import * as events from "@timecalendar/client-core/events"
import { intlClock } from "@timecalendar/client-core/events"

import { isoToDate } from "@/db"
import { eventKey } from "@/features/calendar/data"
import {
  BASKET,
  BASKET_RULE,
  dateKey,
  DENTIST,
  ON_FRIDAY,
  otherRule,
  replaces,
  WEEKLY_SERIES,
} from "@/test-support/weekly-series"

import {
  datesInRange,
  type PersonalEventRow,
  readDatesInRange,
  type StoredEvents,
  toDatedEvent,
} from "./dates"

// Six readers ask for the dates after each change. One of them computes the series, and
// what it keeps must never answer for something else than what the database holds now.

jest.mock("@timecalendar/client-core/events", () => {
  const real = jest.requireActual<typeof events>(
    "@timecalendar/client-core/events",
  )
  return { ...real, datesBetween: jest.fn(real.datesBetween) }
})
const compute = jest.mocked(events.datesBetween)
beforeEach(() => compute.mockClear())

/** A read of the database never gives the same objects twice. */
const readOf = (stored: StoredEvents): StoredEvents => structuredClone(stored)

interface Range {
  from: Date
  to: Date
}

const days = (from: string, to: string): Range => ({
  from: new Date(from),
  to: new Date(to),
})
const PAGES = days("2026-09-14T00:00:00Z", "2026-12-07T00:00:00Z")

const shown = (rows: readonly PersonalEventRow[]) =>
  rows.map((row) => [
    eventKey(row),
    isoToDate(row.startsAt),
    isoToDate(row.endsAt),
    row.title,
    row.color,
  ])

/** The answer of `client-core` for the events in a series, on this range alone. */
const computedAlone = ({ rows, marks }: StoredEvents, range: Range) =>
  jest
    .requireActual<typeof events>("@timecalendar/client-core/events")
    .datesBetween({ events: rows.map(toDatedEvent), marks }, range, intlClock)
    .map(({ event: { id, row }, day, startsAt, endsAt }) => [
      eventKey({ uid: id, ...(day !== null && { day }) }),
      startsAt,
      endsAt,
      row.title,
      row.color,
    ])

const keysOf = (stored: StoredEvents, range = PAGES) =>
  datesInRange(readOf(stored), range)
    .map((row) => eventKey(row))
    .filter((key) => key !== "dentist")

it("computes the series once for all who ask after a change", () => {
  const stored = { ...WEEKLY_SERIES, rows: [...WEEKLY_SERIES.rows].reverse() }
  datesInRange(readOf(stored), PAGES)
  datesInRange(
    readOf(WEEKLY_SERIES),
    days("2026-10-14T22:00:00Z", "2026-10-26T23:00:00Z"),
  )
  datesInRange(
    readOf(stored),
    days("2026-10-14T22:00:00Z", "2026-11-13T23:00:00Z"),
  )
  expect(compute).toHaveBeenCalledTimes(1)
})

it("computes them once for Home, the reminders, the widgets and the tasks", () => {
  // Another title, so that nothing of the test before is kept.
  const rows = WEEKLY_SERIES.rows.map((row) => ({ ...row, title: "Volley" }))
  const today = "2026-10-14T22:00:00Z"
  for (const to of ["2026-10-22", "2026-10-23", "2026-10-26", "2026-11-13"])
    datesInRange(
      readOf({ ...WEEKLY_SERIES, rows }),
      days(today, `${to}T23:00:00Z`),
    )
  expect(compute).toHaveBeenCalledTimes(1)
})

it("gives each reader the dates that it would have computed itself", () => {
  const point = {
    ...BASKET,
    uid: "bell",
    endsAt: BASKET.startsAt,
    repeat: otherRule({ until: null }),
  }
  const night = {
    ...BASKET,
    uid: "night",
    endsAt: "2026-10-17T04:00:00.000Z",
  }
  const rows = [night, point, BASKET, ON_FRIDAY]
  const stored = { ...WEEKLY_SERIES, rows }
  const hour = 60 * 60 * 1000
  const from = Date.parse("2026-10-13T16:30:00Z")
  datesInRange(readOf(stored), PAGES)
  // Starts and ends of ranges right at those of the dates, and an empty range.
  const asked = Array.from({ length: 300 }, (_, step) => ({
    from: new Date(from + step * 1.5 * hour),
    to: new Date(from + step * 1.5 * hour + (step % 7) * 13.5 * hour),
  }))
  const given = asked.map((range) => shown(datesInRange(readOf(stored), range)))
  expect(compute).toHaveBeenCalledTimes(1)
  expect(given).toEqual(asked.map((range) => computedAlone(stored, range)))
})

it("takes nothing from a range that starts later, or ends sooner", () => {
  const asked = [
    days("2026-11-10T00:00:00Z", "2026-11-17T00:00:00Z"),
    days("2026-10-14T00:00:00Z", "2026-11-17T00:00:00Z"),
    days("2026-11-10T00:00:00Z", "2026-12-20T00:00:00Z"),
  ]
  // Another title, so that nothing of the tests before is kept.
  const rows = [{ ...BASKET, title: "Rugby" }]
  const stored = { rows, marks: [] }
  for (const range of asked)
    expect(shown(datesInRange(readOf(stored), range))).toEqual(
      computedAlone(stored, range),
    )
})

it("shows a date until it ends, and not in a range that ends when it starts", () => {
  const stored = { rows: [BASKET], marks: [] }
  const { startsAt, endsAt } = BASKET
  const day = dateKey("basket", "2026-10-15")
  datesInRange(readOf(stored), PAGES)
  expect(keysOf(stored, days("2026-10-15T00:00:00Z", startsAt))).toEqual([])
  expect(keysOf(stored, days(startsAt, endsAt))).toEqual([day])
  expect(keysOf(stored, days(endsAt, "2026-10-16T00:00:00Z"))).toEqual([])
})

describe("what stays in memory", () => {
  const YEAR = days("2026-09-14T00:00:00Z", "2027-09-14T00:00:00Z")

  it("is not the year that Agenda asked for", () => {
    const rows = [{ ...BASKET, title: "Judo" }]
    datesInRange(readOf({ rows, marks: [] }), YEAR)
    datesInRange(readOf({ rows, marks: [] }), PAGES)
    expect(compute).toHaveBeenCalledTimes(2)
    // The year did not take the place of what the others share.
    datesInRange(readOf({ rows, marks: [] }), YEAR)
    datesInRange(readOf({ rows, marks: [] }), PAGES)
    expect(compute).toHaveBeenCalledTimes(3)
  })

  it("is all that the calendar can hold", () => {
    const rows = [{ ...BASKET, title: "Tennis" }]
    // Six chunks, over the night of 25 October when the clocks go back.
    const chunks = days("2026-09-13T22:00:00Z", "2027-02-28T23:00:00Z")
    datesInRange(readOf({ rows, marks: [] }), chunks)
    datesInRange(readOf({ rows, marks: [] }), PAGES)
    expect(compute).toHaveBeenCalledTimes(1)
  })

  it("is nothing once the last series is deleted", () => {
    const rows = [{ ...BASKET, title: "Chess" }, DENTIST]
    datesInRange(readOf({ rows, marks: [] }), PAGES)
    // A screen before its first read says nothing of the series.
    datesInRange({ rows: [], marks: [] }, PAGES)
    datesInRange(readOf({ rows, marks: [] }), PAGES)
    expect(compute).toHaveBeenCalledTimes(1)
    readDatesInRange(readOf({ rows: [DENTIST], marks: [] }), PAGES)
    datesInRange(readOf({ rows, marks: [] }), PAGES)
    expect(compute).toHaveBeenCalledTimes(2)
  })
})

describe("no old date after a change of", () => {
  const series = { rows: [BASKET, DENTIST], marks: [] }
  const mark = (day: string, hidden = true) => ({
    date: { event: "basket", day },
    hidden,
  })
  const nextPart: PersonalEventRow = {
    ...BASKET,
    uid: "part-2",
    startsAt: "2026-11-12T10:00:00.000Z",
    endsAt: "2026-11-12T11:00:00.000Z",
    repeat: JSON.stringify({ ...BASKET_RULE, from: "2026-11-12" }),
    partOf: replaces("2026-11-12"),
  }

  it("the series: its hours, its texts, its rule, and its end", () => {
    const [before] = datesInRange(readOf(series), PAGES).filter(
      ({ uid }) => uid === "basket",
    )
    expect(before).toMatchObject({
      title: "Basketball",
      startsAt: BASKET.startsAt,
    })
    const later = {
      ...BASKET,
      title: "Handball",
      startsAt: "2026-10-15T17:00:00.000Z",
    }
    const [after] = datesInRange(readOf({ ...series, rows: [later] }), PAGES)
    expect(after).toMatchObject({ title: "Handball", startsAt: later.startsAt })
    const ended = { ...BASKET, repeat: otherRule({ until: "2026-10-22" }) }
    expect(keysOf({ ...series, rows: [ended] })).toEqual([
      dateKey("basket", "2026-10-15"),
      dateKey("basket", "2026-10-22"),
    ])
    expect(keysOf({ ...series, rows: [DENTIST] })).toEqual([])
  })

  it("the colour of the series alone", () => {
    const coloursOf = (color: string) =>
      new Set(
        datesInRange(
          readOf({ rows: [{ ...BASKET, color }], marks: [] }),
          PAGES,
        ).map((row) => row.color),
      )
    expect(coloursOf("#112233")).toEqual(new Set(["#112233"]))
    expect(coloursOf("#445566")).toEqual(new Set(["#445566"]))
  })

  it("a mark alone, which hides a date or shows it again", () => {
    const day = dateKey("basket", "2026-11-05")
    expect(keysOf(series)).toContain(day)
    expect(keysOf({ ...series, marks: [mark("2026-11-05")] })).not.toContain(
      day,
    )
    expect(keysOf({ ...series, marks: [mark("2026-11-05", false)] })).toContain(
      day,
    )
  })

  it("a single date alone, which is changed, changed again, and deleted", () => {
    const own = dateKey("friday-23", "2026-10-22")
    const given = dateKey("basket", "2026-10-22")
    const startOf = (rows: PersonalEventRow[]) =>
      datesInRange(readOf({ ...series, rows }), PAGES).find(
        ({ uid }) => uid === "friday-23",
      )?.startsAt
    expect(keysOf(series)).toContain(given)

    const changed = keysOf({ ...series, rows: [BASKET, ON_FRIDAY] })
    expect(changed).toContain(own)
    expect(changed).not.toContain(given)

    const startsAt = "2026-10-23T17:00:00.000Z"
    expect(startOf([BASKET, ON_FRIDAY])).toBe(ON_FRIDAY.startsAt)
    expect(startOf([BASKET, { ...ON_FRIDAY, startsAt }])).toBe(startsAt)
    expect(keysOf(series)).toContain(given)
  })

  it("a later part, which ends the one before", () => {
    const last = dateKey("basket", "2026-11-19")
    expect(keysOf(series)).toContain(last)
    const cut = keysOf({ ...series, rows: [BASKET, nextPart] })
    expect(cut).not.toContain(last)
    expect(cut).toContain(dateKey("part-2", "2026-11-19"))
    expect(keysOf(series)).toContain(last)
  })

  it("the day, or the zone of the phone, which move the range", () => {
    const today = days("2026-10-14T22:00:00Z", "2026-10-22T22:00:00Z")
    expect(keysOf(series, today)).toEqual([
      dateKey("basket", "2026-10-15"),
      dateKey("basket", "2026-10-22"),
    ])
    // The next day in Paris: the practice of the 15th is over.
    const tomorrow = days("2026-10-15T22:00:00Z", "2026-10-23T22:00:00Z")
    expect(keysOf(series, tomorrow)).toEqual([dateKey("basket", "2026-10-22")])
    // In Auckland, the 15th ends before the practice starts, and the 23rd holds it.
    const auckland = days("2026-10-14T11:00:00Z", "2026-10-15T11:00:00Z")
    expect(keysOf(series, auckland)).toEqual([])
    expect(
      keysOf(series, days("2026-10-15T11:00:00Z", "2026-10-16T11:00:00Z")),
    ).toEqual([dateKey("basket", "2026-10-15")])
    // Months later, after a night with the app open.
    expect(
      keysOf(series, days("2026-12-16T23:00:00Z", "2026-12-24T23:00:00Z")),
    ).toEqual([dateKey("basket", "2026-12-17")])
  })
})
