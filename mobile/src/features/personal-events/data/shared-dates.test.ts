import * as events from "@timecalendar/client-core/events"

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

import { datesInRange, type PersonalEventRow, type StoredEvents } from "./dates"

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

const days = (from: string, to: string) => ({
  from: new Date(from),
  to: new Date(to),
})
const PAGES = days("2026-09-14T00:00:00Z", "2026-12-07T00:00:00Z")

const shown = (rows: readonly PersonalEventRow[]) =>
  rows.map((row) => [eventKey(row), row.startsAt, row.endsAt, row.title])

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
  const rows = [night, point, ...WEEKLY_SERIES.rows]
  const stored = { ...WEEKLY_SERIES, rows }
  const hour = 60 * 60 * 1000
  const from = Date.parse("2026-10-13T16:30:00Z")
  datesInRange(readOf(stored), PAGES)
  // Starts and ends of ranges right at those of the dates, and an empty range.
  const asked = Array.from({ length: 300 }, (_, step) => ({
    from: new Date(from + step * 1.5 * hour),
    to: new Date(from + step * 1.5 * hour + (step % 7) * 13.5 * hour),
  }))
  const kept = asked.map((range) => shown(datesInRange(readOf(stored), range)))
  expect(compute).toHaveBeenCalledTimes(1)
  const alone = asked.map((range, index) => {
    // A change of a series that never shows here: nothing is kept for it.
    const other = {
      ...BASKET,
      uid: "other",
      title: `Other ${index}`,
      repeat: otherRule({ from: "2020-01-02", until: "2020-01-09" }),
      startsAt: "2020-01-02T10:00:00.000Z",
      endsAt: "2020-01-02T11:00:00.000Z",
    }
    return shown(
      datesInRange(readOf({ ...stored, rows: [...rows, other] }), {
        from: range.from,
        to: range.to,
      }),
    )
  })
  expect(compute).toHaveBeenCalledTimes(1 + asked.length)
  expect(kept).toEqual(alone)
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
