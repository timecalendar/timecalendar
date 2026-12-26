import { eventKey } from "@/features/calendar/data"
import {
  BASKET,
  countReads,
  dateKey,
  DENTIST,
  FIRST_FIVE_WEEKS,
  inSeries,
  ON_FRIDAY,
  otherRule,
  replaces,
  WEEKLY_SERIES,
} from "@/test-support/weekly-series"

import {
  datesInRange,
  eventAtDate,
  firstDates,
  hasOtherTexts,
  listDates,
  markedDays,
  nextDates,
  type PersonalEventRow,
  storedEvents,
} from "./dates"

const shown = (rows: readonly PersonalEventRow[]) =>
  rows
    .map((row) => [eventKey(row), row.startsAt])
    .sort(([, a = ""], [, b = ""]) => (a < b ? -1 : 1))

const next = (now: string, rows = WEEKLY_SERIES.rows) =>
  shown(
    nextDates({ ...WEEKLY_SERIES, rows }, new Date(now), hasOtherTexts),
  ).filter(([key]) => key !== "dentist")

const at = (uid: string, day?: string) => {
  const row = eventAtDate(WEEKLY_SERIES, { uid, day })
  return row && [eventKey(row), row.startsAt, row.endsAt]
}

describe("without an event that repeats", () => {
  // The screens draw again when this array is another one.
  const stored = storedEvents([DENTIST, { ...DENTIST, uid: " padded " }], [])

  it("gives back the very rows of the database", () => {
    expect(datesInRange(stored, FIRST_FIVE_WEEKS.range)).toBe(stored.rows)
    expect(nextDates(stored, new Date(), hasOtherTexts)).toBe(stored.rows)
    expect(listDates(stored, new Date())).toBe(stored.rows)
    expect(firstDates(stored).rows).toBe(stored.rows)
  })

  it("finds an event by its id, with or without spaces, whatever the day", () => {
    expect(eventAtDate(stored, { uid: "dentist" })).toBe(DENTIST)
    expect(eventAtDate(stored, { uid: "dentist", day: "2026-11-01" })).toBe(
      DENTIST,
    )
    expect(eventAtDate(stored, { uid: "padded" })).toBe(stored.rows[1])
    expect(eventAtDate(stored, { uid: "gone" })).toBeUndefined()
  })
})

describe("the dates of a range", () => {
  it("shows each week, without the hidden day, and the changed date where it is", () => {
    expect(shown(datesInRange(WEEKLY_SERIES, FIRST_FIVE_WEEKS.range))).toEqual(
      FIRST_FIVE_WEEKS.dates,
    )
  })

  it("keeps the length and the texts of the series", () => {
    const [thursday] = datesInRange(WEEKLY_SERIES, {
      from: new Date("2026-10-29T00:00:00.000Z"),
      to: new Date("2026-10-30T00:00:00.000Z"),
    }).filter(({ uid }) => uid === "basket")
    expect(thursday).toEqual({
      ...BASKET,
      series: inSeries(),
      day: "2026-10-29",
      startsAt: "2026-10-29T17:30:00.000Z",
      endsAt: "2026-10-29T19:00:00.000Z",
    })
  })
})

describe("the next date", () => {
  it("is the next one that shows", () => {
    expect(next("2026-10-01T08:00:00Z")).toEqual([
      [dateKey("basket", "2026-10-15"), "2026-10-15T16:30:00.000Z"],
    ])
    // The one of 5 November is hidden.
    expect(next("2026-10-30T08:00:00Z")).toEqual([
      [dateKey("basket", "2026-11-12"), "2026-11-12T17:30:00.000Z"],
    ])
  })

  it("is the changed date, once, when that one comes first", () => {
    expect(next("2026-10-16T08:00:00Z")).toEqual([
      [dateKey("friday-23", "2026-10-22"), "2026-10-23T16:30:00.000Z"],
    ])
  })

  it("shows a changed date apart when its texts differ", () => {
    const rows = [BASKET, { ...ON_FRIDAY, location: "Other gym" }]
    expect(next("2026-10-16T08:00:00Z", rows)).toEqual([
      [dateKey("friday-23", "2026-10-22"), "2026-10-23T16:30:00.000Z"],
      [dateKey("basket", "2026-10-29"), "2026-10-29T17:30:00.000Z"],
    ])
  })

  it("is the last one of a series that ended", () => {
    expect(next("2027-03-01T08:00:00Z")).toEqual([
      [dateKey("basket", "2026-12-17"), "2026-12-17T17:30:00.000Z"],
    ])
  })

  it("is nothing for a series without a date left", () => {
    const only = {
      ...BASKET,
      repeat: otherRule({ until: "2026-10-15" }),
    }
    const marks = [
      { date: { event: "basket", day: "2026-10-15" }, hidden: true },
    ]
    expect(
      nextDates({ rows: [only, DENTIST], marks }, new Date(0), hasOtherTexts),
    ).toEqual([DENTIST])
  })
})

describe("the list of the student", () => {
  const REST = WEEKLY_SERIES.marks
  const TOURNAMENT = { ...ON_FRIDAY, title: "Tournament" }
  const FEW = { ...BASKET, repeat: otherRule({ until: "2026-10-22" }) }
  const list = (now: string, rows: PersonalEventRow[], marks = REST) =>
    shown(listDates({ rows, marks }, new Date(now)))

  it("has the series itself, at the hours of a changed date that comes next", () => {
    expect(list("2026-10-16T08:00:00Z", [BASKET, ON_FRIDAY])).toEqual([
      [dateKey("basket", "2026-10-22"), ON_FRIDAY.startsAt],
    ])
  })

  it("keeps a series to come while its changed date is, also with a line of its own", () => {
    expect(list("2026-10-16T08:00:00Z", [FEW, TOURNAMENT])).toEqual([
      [dateKey("basket", "2026-10-22"), ON_FRIDAY.startsAt],
      [dateKey("friday-23", "2026-10-22"), ON_FRIDAY.startsAt],
    ])
    const [series] = listDates(
      { rows: [FEW, TOURNAMENT], marks: REST },
      new Date("2026-10-16T08:00:00Z"),
    )
    expect(series?.title).toBe("Basketball")
  })

  it("has the last date of a series that ended, and nothing without a date", () => {
    expect(list("2027-03-01T08:00:00Z", [FEW, TOURNAMENT])).toHaveLength(2)
    expect(list("2027-03-01T08:00:00Z", [FEW])).toEqual([
      [dateKey("basket", "2026-10-22"), "2026-10-22T16:30:00.000Z"],
    ])
    const hidden = ["2026-10-15", "2026-10-22"].map((day) => ({
      date: { event: "basket", day },
      hidden: true,
    }))
    expect(list("2026-10-01T08:00:00Z", [FEW], hidden)).toEqual([])
  })
})

describe("the first date of every event", () => {
  it("keeps each event, at the hours of its first date that shows", () => {
    const day = "2026-10-15"
    const marks = [{ date: { event: "basket", day }, hidden: true }]
    const { rows, shown: dates } = firstDates({ ...WEEKLY_SERIES, marks })
    expect(shown(rows)).toEqual([
      [dateKey("basket", "2026-10-22"), ON_FRIDAY.startsAt],
      [dateKey("friday-23", "2026-10-22"), ON_FRIDAY.startsAt],
      ["dentist", DENTIST.startsAt],
    ])
    const friday = { uid: "friday-23", day: "2026-10-22" }
    expect([...dates]).toEqual([
      ["basket", friday],
      ["friday-23", friday],
    ])
  })

  it("leaves an event without a date at its own time", () => {
    const only = {
      ...BASKET,
      repeat: otherRule({ until: "2026-10-15" }),
    }
    const date = { event: "basket", day: "2026-10-15" }
    const marks = [{ date, hidden: true }]
    expect(firstDates({ rows: [only], marks })).toEqual({
      rows: [only],
      shown: new Map([["basket", null]]),
    })
  })
})

it("reads each date of a series once for its tasks", () => {
  const { rows: changed, reads } = countReads(
    Array.from({ length: 120 }, (_, index) => {
      const day = new Date(Date.UTC(2026, 9, 15 + 7 * index))
      const partOf = replaces(day.toISOString().slice(0, 10))
      return { ...ON_FRIDAY, uid: `changed-${index}`, partOf }
    }),
    "startsAt",
  )
  const series = { ...BASKET, repeat: otherRule({ until: null }) }
  const { rows } = firstDates({ rows: [series, ...changed], marks: [] })
  expect(rows).toHaveLength(1 + changed.length)
  // Once for its date, and once for the copy at the hours of that date.
  expect(reads.count).toBeLessThanOrEqual(2 * changed.length)
})

it.each<[string, PersonalEventRow, (string | null)[]]>([
  [
    "a rule that it reads",
    BASKET,
    ["2026-10-22T16:30:00.000Z", "2026-11-05T17:30:00.000Z"],
  ],
  [
    "a series that was moved to Fridays",
    {
      ...BASKET,
      startsAt: "2026-10-16T16:30:00.000Z",
      endsAt: "2026-10-16T18:00:00.000Z",
      repeat: otherRule({ from: "2026-10-16", shift: 1 }),
    },
    ["2026-10-23T16:30:00.000Z", "2026-11-06T17:30:00.000Z"],
  ],
  [
    "a rule of a later version",
    { ...BASKET, repeat: '{"pattern":"later"}' },
    [null, null],
  ],
])("tells a changed date from a removed one, with %s", (_, series, days) => {
  const mark = { event: "basket", hidden: true, fieldStates: null }
  expect(
    markedDays(
      [series, DENTIST, ON_FRIDAY],
      [
        { ...mark, id: "changed", day: "2026-10-22" },
        { ...mark, id: "removed", day: "2026-11-05", hidden: false },
      ],
    ),
  ).toEqual(
    new Map(
      ["changed", "removed"].map((id, index) => {
        const day = days[index]
        const startsAt = day ? new Date(day) : null
        const isReplaced = id === "changed"
        // The mark of a date that came back.
        const isHidden = id === "changed"
        // Nobody can tell which part of the series it is in.
        const name = day ? "Basketball" : null
        return [id, { name, isHidden, isReplaced, startsAt }]
      }),
    ),
  )
})

it("does not look for a series again while the rows are the same", () => {
  const { rows, reads } = countReads(
    Array.from({ length: 4000 }, (_, index) => ({
      ...DENTIST,
      uid: `event-${index}`,
    })),
    "repeat",
  )
  // A screen asks again for each letter of a search.
  for (let letter = 0; letter < 8; letter += 1) {
    const now = new Date(Date.UTC(2026, 9, 16, 8, letter))
    expect(nextDates(storedEvents(rows, []), now, hasOtherTexts)).toBe(rows)
    expect(listDates(storedEvents(rows, []), now)).toBe(rows)
  }
  expect(reads.count).toBe(rows.length)
})

it("shows the first date of a rule whose text is damaged", () => {
  for (const repeat of ["{", "[]", '{"unit":"moon"}']) {
    const stored = { rows: [{ ...BASKET, repeat }], marks: [] }
    expect(shown(datesInRange(stored, FIRST_FIVE_WEEKS.range))).toEqual([
      ["basket", BASKET.startsAt],
    ])
  }
})

describe("the event of a date", () => {
  it("has the hours of that date", () => {
    expect(at("basket", "2026-10-29")).toEqual([
      dateKey("basket", "2026-10-29"),
      "2026-10-29T17:30:00.000Z",
      "2026-10-29T19:00:00.000Z",
    ])
  })

  it("is the first date that still shows, without a day", () => {
    expect(at("basket")?.[0]).toBe(dateKey("basket", "2026-10-15"))
  })

  it("is the event of a changed date, also through its series", () => {
    expect(at("friday-23", "2026-10-22")?.[0]).toBe(
      dateKey("friday-23", "2026-10-22"),
    )
    expect(at("friday-23")?.[0]).toBe(dateKey("friday-23", "2026-10-22"))
    expect(at("basket", "2026-10-22")?.[0]).toBe(
      dateKey("friday-23", "2026-10-22"),
    )
  })

  it.each(["2026-11-05", "2026-10-30", "2026-12-24", "tomorrow"])(
    "is nothing on %s, never another date",
    (day) => {
      expect(at("basket", day)).toBeUndefined()
    },
  )
})
