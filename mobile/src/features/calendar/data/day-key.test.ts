import { formatInTimeZone, fromZonedTime } from "date-fns-tz"

import {
  addDaysInZone,
  atHourInZone,
  dayKey,
  dayKeyToDate,
  minuteOfDayInZone,
  shiftDayKey,
  startOfDayInZone,
  utcDayKey,
  zonedWallTimeToDate,
  zoneOffsetMinutes,
} from "./day-key"

// UTC-instant fixtures + explicit zones, so the suite proves display-zone day
// math regardless of the machine TZ (spec: the 23:30Z midnight-boundary proof).

describe("dayKey", () => {
  it("keys an instant on the display zone's calendar day", () => {
    const instant = new Date("2026-06-15T09:30:00.000Z")
    expect(dayKey(instant, "Europe/Paris")).toBe("2026-06-15")
    expect(dayKey(instant, "Pacific/Noumea")).toBe("2026-06-15")
  })

  it("rolls a 23:30Z instant onto the zone's NEXT day past its midnight", () => {
    const lateEvening = new Date("2026-03-01T23:30:00.000Z")
    // 00:30 March 2 in Paris (UTC+1 in March), 10:30 March 2 in Nouméa…
    expect(dayKey(lateEvening, "Europe/Paris")).toBe("2026-03-02")
    expect(dayKey(lateEvening, "Pacific/Noumea")).toBe("2026-03-02")
    // …but still 13:30 March 1 in Tahiti (UTC−10).
    expect(dayKey(lateEvening, "Pacific/Tahiti")).toBe("2026-03-01")
  })

  it("preserves exact alias and fractional-offset calendar projections", () => {
    const instant = new Date("2026-01-01T04:45:00.000Z")
    expect(dayKey(instant, "US/Eastern")).toBe("2025-12-31")
    expect(dayKey(instant, "Asia/Kathmandu")).toBe("2026-01-01")
  })

  it("does not collide across 1-minute DST transitions in America/St_Johns", () => {
    // In 2010 Newfoundland fell back at 00:01 local time: 02:30Z is 00:00 on
    // Nov 7 (UTC-2:30), while 02:31Z falls back to 23:01 on Nov 6 (UTC-3:30).
    expect(
      dayKey(new Date("2010-11-07T02:30:00.000Z"), "America/St_Johns"),
    ).toBe("2010-11-07")
    expect(
      dayKey(new Date("2010-11-07T02:30:59.999Z"), "America/St_Johns"),
    ).toBe("2010-11-07")
    expect(
      dayKey(new Date("2010-11-07T02:31:00.000Z"), "America/St_Johns"),
    ).toBe("2010-11-06")
  })

  it("assembles YYYY-MM-DD from formatToParts regardless of non-ISO locale formatting", () => {
    // CLDR 42 changed en-CA format() to MM/DD/YYYY; dayKey must read parts by
    // type instead of assuming format() outputs ISO YYYY-MM-DD.
    const originalFormat = Object.getOwnPropertyDescriptor(
      Intl.DateTimeFormat.prototype,
      "format",
    )
    const formatAccessed = jest.fn(() => () => "06/05/2026")
    Object.defineProperty(Intl.DateTimeFormat.prototype, "format", {
      configurable: true,
      get: formatAccessed,
    })
    const partsSpy = jest
      .spyOn(Intl.DateTimeFormat.prototype, "formatToParts")
      .mockReturnValue([
        { type: "month", value: "06" },
        { type: "literal", value: "/" },
        { type: "day", value: "05" },
        { type: "literal", value: "/" },
        { type: "year", value: "2026" },
      ])
    try {
      const key = dayKey(
        new Date("2026-06-05T14:00:00.000Z"),
        "America/Toronto",
      )
      expect(key).toBe("2026-06-05")
      expect(shiftDayKey(key, 1)).toBe("2026-06-06")
      expect(partsSpy).toHaveBeenCalled()
      expect(formatAccessed).not.toHaveBeenCalled()
    } finally {
      partsSpy.mockRestore()
      if (originalFormat !== undefined) {
        Object.defineProperty(
          Intl.DateTimeFormat.prototype,
          "format",
          originalFormat,
        )
      }
    }
  })
})

describe("what is kept between two calls", () => {
  it("keeps each zone apart, and gives a date of its own to each caller", () => {
    const instant = new Date("2026-03-01T23:30:00.000Z")
    for (let again = 0; again < 2; again += 1) {
      expect(dayKey(instant, "Europe/Paris")).toBe("2026-03-02")
      expect(dayKey(instant, "Pacific/Tahiti")).toBe("2026-03-01")
    }
    const start = dayKeyToDate("2026-03-02", "Europe/Paris")
    start.setUTCFullYear(1999)
    expect(dayKeyToDate("2026-03-02", "Europe/Paris").toISOString()).toBe(
      "2026-03-01T23:00:00.000Z",
    )
  })

  it("asks the zone once for an instant it already knows", () => {
    const asked = jest.spyOn(Intl.DateTimeFormat.prototype, "formatToParts")
    // The two sides of the autumn change in Paris: 02:30 is shown twice.
    const summer = new Date("2027-10-31T00:30:00.000Z")
    const winter = new Date("2027-10-31T01:30:00.000Z")
    const read = () =>
      [summer, winter].map((instant) => [
        zoneOffsetMinutes(instant, "Europe/Paris"),
        minuteOfDayInZone(instant, "Europe/Paris"),
      ])
    try {
      const first = read()
      expect(first).toEqual([
        [120, 150],
        [60, 150],
      ])
      const calls = asked.mock.calls.length
      expect(calls).toBeGreaterThan(0)
      expect(read()).toEqual(first)
      expect(asked).toHaveBeenCalledTimes(calls)
    } finally {
      asked.mockRestore()
    }
  })

  it("refuses an invalid date each time", () => {
    for (let again = 0; again < 2; again += 1) {
      expect(() => dayKey(new Date(Number.NaN), "Europe/Paris")).toThrow(
        RangeError,
      )
      expect(() =>
        minuteOfDayInZone(new Date(Number.NaN), "Europe/Paris"),
      ).toThrow(RangeError)
      expect(() =>
        zoneOffsetMinutes(new Date(Number.NaN), "Europe/Paris"),
      ).toThrow(RangeError)
      expect(dayKeyToDate("2026-02-31", "Europe/Paris").getTime()).toBeNaN()
    }
  })
})

describe("dayKeyToDate / startOfDayInZone", () => {
  it("round-trips a key through the zone's midnight instant", () => {
    const midnight = dayKeyToDate("2026-03-02", "Europe/Paris")
    expect(midnight.toISOString()).toBe("2026-03-01T23:00:00.000Z")
    expect(dayKey(midnight, "Europe/Paris")).toBe("2026-03-02")
  })

  it("yields an invalid date for a non-existent day key (the parseFocusDate guard)", () => {
    const invalid = dayKeyToDate("2026-02-31", "Europe/Paris")
    expect(Number.isNaN(invalid.getTime())).toBe(true)
  })

  it("startOfDayInZone lands on the zone's midnight of the instant's day", () => {
    const lateEvening = new Date("2026-03-01T23:30:00.000Z")
    const start = startOfDayInZone(lateEvening, "Europe/Paris")
    // The zone day is March 2; its midnight is 23:00Z March 1 (UTC+1).
    expect(start.toISOString()).toBe("2026-03-01T23:00:00.000Z")
  })
})

describe("addDaysInZone", () => {
  it("shifts by whole zone calendar days", () => {
    const start = dayKeyToDate("2026-06-15", "Pacific/Noumea")
    expect(
      dayKey(addDaysInZone(start, 7, "Pacific/Noumea"), "Pacific/Noumea"),
    ).toBe("2026-06-22")
  })

  it("keeps the zone midnight across a DST transition", () => {
    // Paris springs forward on 2026-03-29: the day is 23h long, but the shifted
    // instant must still be the NEXT zone midnight, not 01:00.
    const beforeDst = dayKeyToDate("2026-03-28", "Europe/Paris")
    const after = addDaysInZone(beforeDst, 2, "Europe/Paris")
    expect(dayKey(after, "Europe/Paris")).toBe("2026-03-30")
    expect(minuteOfDayInZone(after, "Europe/Paris")).toBe(0)
  })
})

describe("atHourInZone / minuteOfDayInZone", () => {
  it("places a wall-clock hour on the instant's zone day", () => {
    const lateEvening = new Date("2026-03-01T23:30:00.000Z") // March 2 in Nouméa
    const nine = atHourInZone(lateEvening, 9, "Pacific/Noumea")
    expect(dayKey(nine, "Pacific/Noumea")).toBe("2026-03-02")
    expect(minuteOfDayInZone(nine, "Pacific/Noumea")).toBe(9 * 60)
  })

  it("reads the zone wall-clock minute of an instant", () => {
    const instant = new Date("2026-06-15T07:45:00.000Z")
    expect(minuteOfDayInZone(instant, "Europe/Paris")).toBe(9 * 60 + 45)
    expect(minuteOfDayInZone(instant, "Pacific/Noumea")).toBe(18 * 60 + 45)
  })
})

describe("utcDayKey", () => {
  it("formats the UTC calendar day as zero-padded YYYY-MM-DD", () => {
    // An all-day event stored as UTC midnight keys on its UTC day in EVERY
    // timezone (the floating-date property) — read off UTC, never a zone.
    expect(utcDayKey(new Date("2026-05-25T00:00:00.000Z"))).toBe("2026-05-25")
    expect(utcDayKey(new Date("2026-01-05T00:00:00.000Z"))).toBe("2026-01-05")
  })

  it("keys the last covered day off the exclusive-end minus one millisecond", () => {
    // endsAt is the EXCLUSIVE end (05-26T00:00Z for a single May 25 all-day event);
    // endsAt − 1ms lands on the last covered UTC day.
    const exclusiveEnd = new Date("2026-05-26T00:00:00.000Z")
    expect(utcDayKey(new Date(exclusiveEnd.getTime() - 1))).toBe("2026-05-25")
  })
})

describe("zoneOffsetMinutes", () => {
  it.each([
    ["UTC", "2026-06-15T12:00:00Z", 0],
    ["Asia/Kathmandu", "2026-06-15T12:00:00Z", 345],
    ["America/St_Johns", "2026-03-08T05:29:59Z", -210],
    ["America/St_Johns", "2026-03-08T05:30:00Z", -150],
    ["Europe/Paris", "2026-10-25T00:59:59Z", 120],
    ["Europe/Paris", "2026-10-25T01:00:00Z", 60],
    ["Pacific/Kiritimati", "2026-06-15T12:00:00Z", 840],
    ["Pacific/Pago_Pago", "2026-06-15T12:00:00Z", -660],
  ])("reads %s at %s", (zone, instant, expected) => {
    expect(zoneOffsetMinutes(new Date(instant), zone)).toBe(expected)
  })

  it("throws for an unsupported zone", () => {
    expect(() => zoneOffsetMinutes(new Date(0), "Not/AZone")).toThrow()
  })

  it("reads Europe/Paris offset in June even when Hermes splits GMT+02:00 punctuation in formatToParts", () => {
    // Hermes on Apple platforms (PlatformIntlApple.mm) tokenizes `GMT+02:00` at
    // punctuation boundaries (`+`, `:`), producing separate parts instead of a
    // single `timeZoneName: "GMT+02:00"` part.
    const original = Intl.DateTimeFormat.prototype.formatToParts
    const spy = jest
      .spyOn(Intl.DateTimeFormat.prototype, "formatToParts")
      .mockImplementation(function (this: Intl.DateTimeFormat, date) {
        const parts = original.call(this, date)
        return parts.flatMap((part) => {
          if (part.type !== "timeZoneName") return [part]
          const match = /^(GMT|UTC)([+\-\u2212])(\d{2}):(\d{2})$/.exec(
            part.value,
          )
          if (match === null) return [part]
          return [
            { type: "timeZoneName" as const, value: match[1]! },
            { type: "literal" as const, value: match[2]! },
            { type: "literal" as const, value: match[3]! },
            { type: "literal" as const, value: ":" },
            { type: "literal" as const, value: match[4]! },
          ]
        })
      })
    try {
      expect(
        zoneOffsetMinutes(new Date("2028-06-15T12:00:00.000Z"), "Europe/Paris"),
      ).toBe(120)
    } finally {
      spy.mockRestore()
    }
  })
})

// Zones whose DST gap starts at MIDNIGHT have no 00:00 on their spring day; the
// day begins when the clock jumps to 01:00. Every "start of day" must land on
// that first real instant, never on the previous day's 23:00.
describe("midnight-DST-gap zones", () => {
  it.each([
    // America/Santiago springs forward at 24:00 on 2026-09-05 (−04 → −03).
    ["America/Santiago", "2026-09-06", "2026-09-06T04:00:00.000Z"],
  ])("starts %s's %s at 01:00 wall clock", (zone, key, expected) => {
    const start = dayKeyToDate(key, zone)
    expect(start.toISOString()).toBe(expected)
    expect(dayKey(start, zone)).toBe(key)
    expect(minuteOfDayInZone(start, zone)).toBe(60)
    expect(
      startOfDayInZone(new Date("2026-09-06T15:00:00.000Z"), zone),
    ).toEqual(start)
  })

  it("shifts a day start onto the gap day's real start and back to midnight", () => {
    const zone = "America/Santiago"
    const before = dayKeyToDate("2026-09-05", zone)
    expect(addDaysInZone(before, 1, zone).toISOString()).toBe(
      "2026-09-06T04:00:00.000Z",
    )
    const after = addDaysInZone(before, 2, zone)
    expect(dayKey(after, zone)).toBe("2026-09-07")
    expect(minuteOfDayInZone(after, zone)).toBe(0)
    expect(atHourInZone(after, 0, zone)).toEqual(after)
  })

  it("keeps a non-midnight wall-clock time across the shift", () => {
    const zone = "Europe/Paris"
    // 09:30 CET on 2026-03-28 → 09:30 CEST on 2026-03-29.
    const morning = new Date("2026-03-28T08:30:00.000Z")
    expect(addDaysInZone(morning, 1, zone).toISOString()).toBe(
      "2026-03-29T07:30:00.000Z",
    )
  })
})

// A sub-hour wall time (00:00:00.001–00:59:59.999) shifted ONTO a midnight
// spring-forward gap day has no instant on that day: it moves past the gap
// (00:30 → 01:30) instead of resolving back onto the previous day.
describe("addDaysInZone onto a midnight spring-forward gap", () => {
  it.each([
    // [zone, source instant (wall 00:30), days, target key, expected instant]
    [
      "Atlantic/Azores",
      "2026-03-28T01:30:00.000Z",
      1,
      "2026-03-29",
      "2026-03-29T01:30:00.000Z",
    ],
    [
      "America/Santiago",
      "2026-09-05T04:30:00.000Z",
      1,
      "2026-09-06",
      "2026-09-06T04:30:00.000Z",
    ],
    [
      "Atlantic/Azores",
      "2026-03-30T00:30:00.000Z",
      -1,
      "2026-03-29",
      "2026-03-29T01:30:00.000Z",
    ],
  ])("%s %s %+d day lands on %s", (zone, source, days, target, expected) => {
    const shifted = addDaysInZone(new Date(source), days, zone)
    expect(dayKey(shifted, zone)).toBe(target)
    expect(shifted.toISOString()).toBe(expected)
  })

  it("lands on the target day for every sub-hour edge time", () => {
    const zone = "Atlantic/Azores"
    // 2026-03-28 is UTC−1: wall 00:00:00.001 and 00:59:59.999.
    for (const source of [
      "2026-03-28T01:00:00.001Z",
      "2026-03-28T01:59:59.999Z",
    ]) {
      const shifted = addDaysInZone(new Date(source), 1, zone)
      expect(dayKey(shifted, zone)).toBe("2026-03-29")
    }
  })
})

// Atlantic/Azores falls back at 01:00 → 00:00 on 2026-10-25 (+00 → −01), so the
// day shows midnight TWICE. The day starts at the FIRST one (00:00Z); an event
// at 00:15–00:45Z belongs to that day and sits inside its first hour.
describe("midnight-DST-fold zones", () => {
  const zone = "Atlantic/Azores"

  it("starts the fold day at its FIRST midnight", () => {
    const start = dayKeyToDate("2026-10-25", zone)
    expect(start.toISOString()).toBe("2026-10-25T00:00:00.000Z")
    expect(dayKey(start, zone)).toBe("2026-10-25")
    expect(dayKey(new Date(start.getTime() - 1), zone)).toBe("2026-10-24")
  })

  it("keys a 00:15–00:45Z event onto the fold day after its start", () => {
    const start = dayKeyToDate("2026-10-25", zone)
    const eventStart = new Date("2026-10-25T00:15:00.000Z")
    const eventEnd = new Date("2026-10-25T00:45:00.000Z")
    expect(dayKey(eventStart, zone)).toBe("2026-10-25")
    expect(eventStart.getTime()).toBeGreaterThanOrEqual(start.getTime())
    expect(startOfDayInZone(eventEnd, zone)).toEqual(start)
    expect(minuteOfDayInZone(eventStart, zone)).toBe(15)
  })

  it("leaves the neighbouring days on their single midnight", () => {
    expect(dayKeyToDate("2026-10-24", zone).toISOString()).toBe(
      "2026-10-24T00:00:00.000Z",
    )
    expect(dayKeyToDate("2026-10-26", zone).toISOString()).toBe(
      "2026-10-26T01:00:00.000Z",
    )
    expect(
      addDaysInZone(dayKeyToDate("2026-10-24", zone), 1, zone).toISOString(),
    ).toBe("2026-10-25T00:00:00.000Z")
  })
})

describe("minuteOfDayInZone across display-zone transitions", () => {
  it.each([
    // America/New_York and Europe/Paris switch on different dates: on March 8
    // only New York has moved. The display zone's own rules must apply,
    // whatever zone the device (TZ) sits in.
    ["Europe/Paris", "2026-03-08T08:00:00.000Z", 9 * 60],
    // 02:30 in Paris falls in New York's own spring gap (02:00–03:00 that
    // night): a device-local proxy Date on a New York phone reads 03:30.
    ["Europe/Paris", "2026-03-08T01:30:00.000Z", 2 * 60 + 30],
    ["America/New_York", "2026-03-08T08:00:00.000Z", 4 * 60],
    ["Europe/Paris", "2026-10-25T00:30:00.000Z", 2 * 60 + 30],
    ["Europe/Paris", "2026-10-25T01:30:00.000Z", 2 * 60 + 30],
    ["Pacific/Kiritimati", "2026-06-15T10:00:00.000Z", 0],
    ["America/Santiago", "2026-09-06T04:00:00.000Z", 60],
  ])("reads %s at %s", (zone, instant, expected) => {
    expect(minuteOfDayInZone(new Date(instant), zone)).toBe(expected)
  })
})

describe("shiftDayKey", () => {
  it("moves across month, year and leap-day boundaries", () => {
    expect(shiftDayKey("2028-02-28", 1)).toBe("2028-02-29")
    expect(shiftDayKey("2026-12-31", 1)).toBe("2027-01-01")
    expect(shiftDayKey("2026-03-01", -1)).toBe("2026-02-28")
  })

  it("rejects a malformed key", () => {
    expect(() => shiftDayKey("2026-3-1", 1)).toThrow(RangeError)
  })
})

describe("Intl parity across DST transitions and timezones", () => {
  it("starts Africa/Cairo spring-forward midnight gap at 01:00 wall clock", () => {
    // Africa/Cairo springs forward 00:00 -> 01:00 on 2026-04-24 (+02 -> +03).
    const start = dayKeyToDate("2026-04-24", "Africa/Cairo")
    expect(start.toISOString()).toBe("2026-04-23T22:00:00.000Z")
    expect(dayKey(start, "Africa/Cairo")).toBe("2026-04-24")
    expect(minuteOfDayInZone(start, "Africa/Cairo")).toBe(60)
  })

  it("matches date-fns-tz across every day of 2026 for DST and fractional zones", () => {
    const zones = [
      "Europe/Paris",
      "America/New_York",
      "America/Santiago",
      "Africa/Cairo",
      "Atlantic/Azores",
      "America/St_Johns",
      "Asia/Kathmandu",
      "Pacific/Kiritimati",
      "Pacific/Pago_Pago",
    ]
    for (const zone of zones) {
      for (let i = 0; i < 365; i += 1) {
        const probe = new Date(Date.UTC(2026, 0, 1 + i, 12, 0, 0))
        const key = probe.toISOString().slice(0, 10)
        // Offset parity
        const expectedOffsetStr = formatInTimeZone(probe, zone, "xxx")
        const mag =
          Number(expectedOffsetStr.slice(1, 3)) * 60 +
          Number(expectedOffsetStr.slice(4, 6))
        const expectedOffset = expectedOffsetStr.startsWith("-") ? -mag : mag
        expect(zoneOffsetMinutes(probe, zone)).toBe(expectedOffset)
        // Evening wall time (20:30) parity with fromZonedTime
        expect(zonedWallTimeToDate(key, 20, 30, zone).getTime()).toBe(
          fromZonedTime(`${key}T20:30:00`, zone).getTime(),
        )
      }
    }
  })
})
