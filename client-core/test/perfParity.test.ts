import { describe, expect, it } from "vitest"
import {
  copyClass,
  findClass,
  indexTimetable,
  type TimetableClass,
} from "../src/classes"
import { readInstant } from "../src/classes/identity"
import {
  datesBetween,
  type DatedContent,
  type DatedEvent,
  findDate,
  givenDates,
  intlClock,
  planSeriesEdit,
  questionOfSeriesEdit,
  type SeriesContent,
  type SeriesEvent,
  type SeriesIds,
  unsureDates,
  type ZoneClock,
} from "../src/events"
import { DAY_MS, dayOfNumber, isDay, numberOfDay } from "../src/events/days"
import { openContent } from "../src/events/families"
import { openWallClock } from "../src/events/zones"
import { findExamKeyword, resolveExamStatus } from "../src/exams"
import { normalizeSubjectKey } from "../src/subjects"

const REFERENCE_INSTANT =
  /^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d)(?::(\d\d)(?:\.\d+)?)?(?:Z|([+-])(\d\d):?(\d\d))$/u
const FIRST_SECOND = Date.UTC(1000, 0, 1) / 1000
const LAST_SECOND = Date.UTC(9999, 11, 31, 23, 59, 59) / 1000

function referenceReadInstant(value: unknown): number | null {
  const parts = typeof value === "string" ? REFERENCE_INSTANT.exec(value) : null
  if (!parts) return null
  const [, y, mo, d, h, mi, s = "0", sign, offsetH = "0", offsetMi = "0"] =
    parts
  const [year, month, day] = [Number(y), Number(mo), Number(d)]
  const [hours, minutes, seconds] = [Number(h), Number(mi), Number(s)]
  const isReal =
    year >= 100 &&
    month >= 1 &&
    month <= 12 &&
    day >= 1 &&
    (day <= 28 || day <= new Date(Date.UTC(year, month, 0)).getUTCDate()) &&
    hours <= 23 &&
    minutes <= 59 &&
    seconds <= 59 &&
    Number(offsetH) <= 23 &&
    Number(offsetMi) <= 59
  if (!isReal) return null
  const offset = Number(offsetH) * 3600 + Number(offsetMi) * 60
  const instant =
    Date.UTC(year, month - 1, day, hours, minutes, seconds) / 1000 -
    (sign === "-" ? -offset : offset)
  return instant >= FIRST_SECOND && instant <= LAST_SECOND ? instant : null
}

function referenceNumberOfDay(day: string): number {
  const [year = 0, month = 0, date = 0] = day.split("-").map(Number)
  return Date.UTC(year, month - 1, date) / DAY_MS
}

describe("days fast paths and bounded cache", () => {
  it("matches Date.UTC and toISOString across all 1,461 days of 2025 to 2028", () => {
    const start = Date.UTC(2025, 0, 1) / DAY_MS
    for (let offset = 0; offset < 1461; offset += 1) {
      const n = start + offset
      const expected = new Date(n * DAY_MS).toISOString().slice(0, 10)
      expect(dayOfNumber(n)).toBe(expected)
      expect(numberOfDay(expected)).toBe(n)
      expect(isDay(expected)).toBe(true)
    }
  })

  it("evicts oldest day entries past the cache bound without mismatching", () => {
    const start = Date.UTC(2015, 0, 1) / DAY_MS
    for (let offset = 0; offset < 5000; offset += 1) {
      const n = start + offset
      expect(dayOfNumber(n)).toBe(
        new Date(n * DAY_MS).toISOString().slice(0, 10),
      )
    }
    // Re-reading evicted earliest entries still computes the exact date.
    for (let offset = 0; offset < 50; offset += 1) {
      const n = start + offset
      expect(dayOfNumber(n)).toBe(
        new Date(n * DAY_MS).toISOString().slice(0, 10),
      )
    }
  })

  it("matches Date.UTC fallback on leap years, overflow dates, pre-100 years and malformed input", () => {
    const cases = [
      "1000-01-01",
      "1969-12-31",
      "1970-01-01",
      "2000-02-29",
      "2024-02-29",
      "2026-02-29",
      "2026-02-30",
      "2100-02-29",
      "9999-12-31",
      "0050-01-01",
      "0099-12-31",
      "0100-01-01",
      "2026-13-01",
      "2026-00-10",
      "2026-01-00",
      "2026-1-1",
      "bad",
      "",
      "2026-01-01-extra",
      "2026/01/01",
    ]
    for (const input of cases) {
      const actual = numberOfDay(input)
      const expected = referenceNumberOfDay(input)
      if (Number.isNaN(expected)) expect(actual).toBeNaN()
      else expect(actual).toBe(expected)
    }
  })
})

describe("shared wall-clock and openContent freshness", () => {
  it("preserves exact DST transitions across five time zones", () => {
    const zones = [
      "Europe/Paris",
      "America/New_York",
      "Asia/Tokyo",
      "Australia/Lord_Howe",
      "UTC",
    ]
    const hour = 3_600_000
    const events: DatedEvent[] = []
    for (const zone of zones) {
      for (const h of [0, 1, 2, 3, 23]) {
        const startMs = Date.UTC(2026, 0, 1) + h * hour
        events.push({
          id: `${zone}-${h}`,
          time: {
            startsAt: new Date(startMs),
            endsAt: new Date(startMs + 90 * 60 * 1000),
          },
          repeat: {
            from: "2026-01-01",
            shift: 0,
            every: 1,
            unit: "day",
            weekdays: null,
            until: "2026-12-31",
            zone,
          },
        })
      }
    }
    const content: DatedContent<DatedEvent> = { events, marks: [] }
    const range = {
      from: new Date("2026-01-01T00:00:00Z"),
      to: new Date("2027-01-01T00:00:00Z"),
    }
    // Compare cached intlClock against a fresh unshared wrapper clock.
    const unsharedClock: ZoneClock = (zone) => intlClock(zone)
    const cachedDates = datesBetween(content, range, intlClock).map((d) => [
      d.event.id,
      d.day,
      d.startsAt.toISOString(),
      d.endsAt.toISOString(),
    ])
    const freshDates = datesBetween(
      { events: [...events], marks: [] },
      range,
      unsharedClock,
    ).map((d) => [
      d.event.id,
      d.day,
      d.startsAt.toISOString(),
      d.endsAt.toISOString(),
    ])
    expect(cachedDates).toEqual(freshDates)
  })

  it("does not return stale openContent results when content arrays are mutated in place", () => {
    const first: DatedEvent = {
      id: "s1",
      time: {
        startsAt: new Date("2026-10-01T08:00:00Z"),
        endsAt: new Date("2026-10-01T09:00:00Z"),
      },
      repeat: {
        from: "2026-10-01",
        shift: 0,
        every: 1,
        unit: "week",
        weekdays: null,
        until: "2026-10-29",
        zone: "Europe/Paris",
      },
    }
    const events: DatedEvent[] = [first]
    const marks: { date: { event: string; day: string }; hidden: boolean }[] =
      []
    const content = { events, marks }
    const range = {
      from: new Date("2026-10-01T00:00:00Z"),
      to: new Date("2026-11-01T00:00:00Z"),
    }
    expect(datesBetween(content, range, intlClock)).toHaveLength(5)
    marks.push({ date: { event: "s1", day: "2026-10-08" }, hidden: true })
    expect(datesBetween(content, range, intlClock)).toHaveLength(4)
    events.push({
      id: "c1",
      time: {
        startsAt: new Date("2026-10-16T10:00:00Z"),
        endsAt: new Date("2026-10-16T11:00:00Z"),
      },
      partOf: { event: "s1", day: "2026-10-15" },
    })
    expect(givenDates(content, intlClock).has("c1")).toBe(true)
    expect(unsureDates(content, intlClock).size).toBe(0)
  })

  it("observes nested mark hidden mutations immediately across openContent, datesBetween, findDate and planSeriesEdit", () => {
    const seriesEvent: SeriesEvent = {
      id: "s1",
      title: "Maths",
      color: "#228be6",
      time: {
        startsAt: new Date("2026-10-01T08:00:00Z"),
        endsAt: new Date("2026-10-01T09:00:00Z"),
      },
      repeat: {
        from: "2026-10-01",
        shift: 0,
        every: 1,
        unit: "week",
        weekdays: null,
        until: "2026-10-15",
        zone: "Europe/Paris",
      },
    }
    const mark = {
      date: { event: "s1", day: "2026-10-08" as const },
      hidden: false,
    }
    const content: SeriesContent = {
      events: [seriesEvent],
      marks: [mark],
      tasks: [],
    }
    const range = {
      from: new Date("2026-10-01T00:00:00Z"),
      to: new Date("2026-10-20T00:00:00Z"),
    }
    const open = { event: "s1", day: "2026-10-08" as const }
    const ids: SeriesIds = {
      dateMark: ({ event, day }) => `mark-${event}-${day}`,
      changedDate: ({ event, day }) => `chg-${event}-${day}`,
      newId: () => "new-id",
    }

    // Prime any cache with the visible occurrence and capture the question.
    expect(
      openContent(content, intlClock).series[0]?.hidden.has("2026-10-08"),
    ).toBe(false)
    expect(datesBetween(content, range, intlClock)).toHaveLength(3)
    expect(findDate(content, open, intlClock)?.day).toBe("2026-10-08")
    const question = questionOfSeriesEdit({
      content,
      open,
      edit: { do: "delete" },
      clock: intlClock,
    })
    expect(question).not.toBeNull()

    // Mutate only the nested hidden flag: array identity, length, first and last refs stay identical.
    mark.hidden = true

    expect(
      openContent(content, intlClock).series[0]?.hidden.has("2026-10-08"),
    ).toBe(true)
    expect(datesBetween(content, range, intlClock).map((d) => d.day)).toEqual([
      "2026-10-01",
      "2026-10-15",
    ])
    expect(findDate(content, open, intlClock)).toBeUndefined()
    expect(
      planSeriesEdit({
        content,
        open,
        edit: { do: "delete" },
        clock: intlClock,
        question: question!,
        answer: "all",
        ids,
      }),
    ).toBeNull()
  })

  it("observes interior event replacements immediately across openContent, datesBetween, findDate and planSeriesEdit", () => {
    const firstEvent: SeriesEvent = {
      id: "before",
      title: "Before",
      color: "#228be6",
      time: {
        startsAt: new Date("2026-10-01T06:00:00Z"),
        endsAt: new Date("2026-10-01T07:00:00Z"),
      },
    }
    const middleSeries: SeriesEvent = {
      id: "s1",
      title: "Physics",
      color: "#228be6",
      time: {
        startsAt: new Date("2026-10-01T08:00:00Z"),
        endsAt: new Date("2026-10-01T09:00:00Z"),
      },
      repeat: {
        from: "2026-10-01",
        shift: 0,
        every: 1,
        unit: "week",
        weekdays: null,
        until: "2026-10-15",
        zone: "Europe/Paris",
      },
    }
    const lastEvent: SeriesEvent = {
      id: "after",
      title: "After",
      color: "#228be6",
      time: {
        startsAt: new Date("2026-10-20T08:00:00Z"),
        endsAt: new Date("2026-10-20T09:00:00Z"),
      },
    }
    const events: SeriesEvent[] = [firstEvent, middleSeries, lastEvent]
    const content: SeriesContent = { events, marks: [], tasks: [] }
    const range = {
      from: new Date("2026-10-01T00:00:00Z"),
      to: new Date("2026-10-25T00:00:00Z"),
    }
    const open = { event: "s1", day: "2026-10-15" as const }
    const ids: SeriesIds = {
      dateMark: ({ event, day }) => `mark-${event}-${day}`,
      changedDate: ({ event, day }) => `chg-${event}-${day}`,
      newId: () => "new-id",
    }

    expect(openContent(content, intlClock).series[0]?.repeat.until).toBe(
      "2026-10-15",
    )
    expect(datesBetween(content, range, intlClock)).toHaveLength(5)
    expect(findDate(content, open, intlClock)?.day).toBe("2026-10-15")
    const question = questionOfSeriesEdit({
      content,
      open,
      edit: { do: "delete" },
      clock: intlClock,
    })
    expect(question).not.toBeNull()

    // Replace the interior element in place: array identity, length, first and last elements stay identical.
    events[1] = {
      ...middleSeries,
      repeat: {
        from: "2026-10-01",
        shift: 0,
        every: 1,
        unit: "week",
        weekdays: null,
        until: "2026-10-08",
        zone: "Europe/Paris",
      },
    }

    expect(openContent(content, intlClock).series[0]?.repeat.until).toBe(
      "2026-10-08",
    )
    expect(
      datesBetween(content, range, intlClock)
        .filter((d) => d.event.id === "s1")
        .map((d) => d.day),
    ).toEqual(["2026-10-01", "2026-10-08"])
    expect(findDate(content, open, intlClock)).toBeUndefined()
    expect(
      planSeriesEdit({
        content,
        open,
        edit: { do: "delete" },
        clock: intlClock,
        question: question!,
        answer: "all",
        ids,
      }),
    ).toBeNull()
  })

  it("never shares cached offsets with a custom ZoneClock", () => {
    let offsetMinutes = 60
    const customClock: ZoneClock = () => () => offsetMinutes
    const first = openWallClock("Europe/Paris", customClock)
    expect(first?.shownAt(Date.UTC(2026, 5, 1, 10, 0))).toBe(
      Date.UTC(2026, 5, 1, 11, 0),
    )
    offsetMinutes = 120
    const second = openWallClock("Europe/Paris", customClock)
    expect(second?.shownAt(Date.UTC(2026, 5, 1, 10, 0))).toBe(
      Date.UTC(2026, 5, 1, 12, 0),
    )
  })
})

describe("readInstant charCode parity", () => {
  it("matches the regex + Date.UTC reference on valid, boundary, leap and malformed inputs", () => {
    const cases: unknown[] = [
      "2026-12-15T08:00:00.000Z",
      "2026-12-15T08:00:00Z",
      "2026-12-15T08:00Z",
      "2026-12-15T08:00:00.123456789Z",
      "2026-12-15T08:00:00+02:00",
      "2026-12-15T08:00:00-05:30",
      "2026-12-15T08:00:00+0200",
      "2026-12-15T08:00+00:00",
      "2026-12-15T08:00-00:00",
      "1969-12-31T23:59:59Z",
      "1970-01-01T00:00:00Z",
      "1000-01-01T00:00:00Z",
      "0999-12-31T23:30:00-01:00",
      "1000-01-01T00:00:00+01:00",
      "9999-12-31T23:59:59Z",
      "9999-12-31T23:59:59-01:00",
      "2024-02-29T12:00:00Z",
      "2000-02-29T12:00:00Z",
      "2026-02-29T12:00:00Z",
      "2100-02-29T12:00:00Z",
      "2026-04-31T12:00:00Z",
      "2026-04-30T23:59:59Z",
      "2026-04-30T24:00:00Z",
      "2026-04-30T12:60:00Z",
      "2026-04-30T12:00:60Z",
      "2026-04-30T12:00:00+24:00",
      "2026-04-30T12:00:00+02:60",
      "2026-04-30T12:00:00.Z",
      "2026-04-30T12:00.000Z",
      "2026-04-30T12:00:00",
      "2026-04-30 12:00:00Z",
      "2026-04-30T12:00:00z",
      "2026-04-30T12:00:00Z ",
      " 2026-04-30T12:00:00Z",
      "2026-04-30T12:00:00+02:",
      "2026-04-30T12:00:00+02:001",
      "0050-01-01T00:00:00Z",
      "0099-12-31T23:59:59Z",
      "0100-01-01T00:00:00Z",
      "",
      null,
      undefined,
      12345,
    ]
    for (const input of cases) {
      expect(readInstant(input)).toBe(referenceReadInstant(input))
    }
  })
})

describe("Rule 4 same-UID secondary index parity", () => {
  it("preserves exact matching and ambiguity semantics with many same-UID classes", () => {
    // 12 filler classes sharing uid "shared" force the secondary index path (>= 8 entries).
    const fillers: TimetableClass[] = Array.from({ length: 12 }, (_, i) => ({
      uid: "shared",
      title: `Filler ${i}`,
      start: new Date(
        Date.UTC(2026, 8, 20) + (i + 1) * 3_600_000,
      ).toISOString(),
      calendarId: "c1",
    }))
    const base: TimetableClass[] = [
      {
        uid: "shared",
        title: "Unique Moved",
        start: "2026-09-01T08:00:00Z",
        calendarId: "c1",
      },
      {
        uid: "shared",
        title: "Moved With Far Twin",
        start: "2026-09-01T08:00:00Z",
        calendarId: "c1",
      },
      {
        uid: "shared",
        title: "Ambiguous Moved",
        start: "2026-09-01T08:00:00Z",
        calendarId: "c1",
      },
      {
        uid: "shared",
        title: "Renamed Same Start",
        start: "2026-09-10T08:00:00Z",
        calendarId: "c1",
      },
      {
        uid: "shared",
        title: "Two Same Start",
        start: "2026-09-11T08:00:00Z",
        calendarId: "c1",
      },
      {
        uid: "shared",
        title: "Both Title And Start",
        start: "2026-09-12T08:00:00Z",
        calendarId: "c1",
      },
    ]
    const after: TimetableClass[] = [
      ...fillers,
      {
        uid: "shared",
        title: "Unique Moved",
        start: "2026-10-01T08:00:00Z",
        calendarId: "c1",
      },
      {
        uid: "shared",
        title: "Moved With Far Twin",
        start: "2026-10-01T08:00:00Z",
        calendarId: "c1",
      },
      {
        uid: "shared",
        title: "Moved With Far Twin",
        start: "2027-02-15T08:00:00Z",
        calendarId: "c1",
      },
      {
        uid: "shared",
        title: "Ambiguous Moved",
        start: "2026-10-01T08:00:00Z",
        calendarId: "c1",
      },
      {
        uid: "shared",
        title: "Ambiguous Moved",
        start: "2026-10-02T08:00:00Z",
        calendarId: "c1",
      },
      {
        uid: "shared",
        title: "Completely New Title",
        start: "2026-09-10T08:00:00Z",
        calendarId: "c1",
      },
      {
        uid: "shared",
        title: "Start Collision A",
        start: "2026-09-11T08:00:00Z",
        calendarId: "c1",
      },
      {
        uid: "shared",
        title: "Start Collision B",
        start: "2026-09-11T08:00:00Z",
        calendarId: "c1",
      },
      {
        uid: "shared",
        title: "Other Title At Old Start",
        start: "2026-09-12T08:00:00Z",
        calendarId: "c1",
      },
      {
        uid: "shared",
        title: "Both Title And Start",
        start: "2026-10-12T08:00:00Z",
        calendarId: "c1",
      },
    ]
    const beforeTt = indexTimetable(base, [{ id: "c1" }])
    const afterTt = indexTimetable(after, [{ id: "c1" }])
    const copies = base.map((e) => copyClass(e, beforeTt))

    expect(findClass(copies[0], afterTt)).toMatchObject({
      rule: 4,
      events: [{ title: "Unique Moved", start: "2026-10-01T08:00:00Z" }],
    })
    expect(findClass(copies[1], afterTt)).toMatchObject({
      rule: 4,
      events: [{ title: "Moved With Far Twin", start: "2026-10-01T08:00:00Z" }],
    })
    expect(findClass(copies[2], afterTt)).toBeNull()
    expect(findClass(copies[3], afterTt)).toMatchObject({
      rule: 4,
      events: [
        { title: "Completely New Title", start: "2026-09-10T08:00:00Z" },
      ],
    })
    expect(findClass(copies[4], afterTt)).toBeNull()
    expect(findClass(copies[5], afterTt)).toBeNull()
  })
})

describe("subject key and exam keyword bounded caches", () => {
  it("evicts oldest entries past 2,048 items and handles long strings cleanly", () => {
    for (let i = 0; i < 2500; i += 1) {
      expect(normalizeSubjectKey(`  Cours   ${i} `)).toBe(`cours ${i}`)
      expect(findExamKeyword(`Partiel ${i}`)).toBe("partiel")
      expect(findExamKeyword(`Cours normal ${i}`)).toBeUndefined()
    }
    const longExam = `${"a".repeat(600)} Partiel`
    expect(findExamKeyword(longExam)).toBe("partiel")
    expect(normalizeSubjectKey(`  ${"A".repeat(600)}  `)).toBe("a".repeat(600))
  })

  it("skips duplicate originalTitle checks and resolves tag keywords without mutating tags", () => {
    const tags = Object.freeze(["CM", "Partiel", "TD"])
    const same = resolveExamStatus({
      title: "Algèbre",
      originalTitle: "Algèbre",
      tags,
    })
    expect(same).toEqual({
      isExam: true,
      source: "keyword",
      autoDetected: true,
      isOverridden: false,
      matchedKeyword: "partiel",
    })
    const renamed = resolveExamStatus({
      title: "Mon cours",
      originalTitle: "DS Maths",
      tags: [],
    })
    expect(renamed).toEqual({
      isExam: true,
      source: "keyword",
      autoDetected: true,
      isOverridden: false,
      matchedKeyword: "ds",
    })
  })
})
