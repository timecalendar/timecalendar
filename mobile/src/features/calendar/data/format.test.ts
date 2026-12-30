import {
  formatClockTime,
  formatCompactMonthYear,
  formatDayAs,
  formatDayHeaderParts,
  formatDayMonth,
  formatDayOfYear,
  formatEventDateRange,
  formatFullDateTime,
  formatFullDay,
  formatHourStartLabel,
  formatListedDays,
  formatMonthYear,
  formatNarrowWeekday,
  formatShortDateTime,
  formatShortDay,
  formatTime,
  formatTimeRange,
  formatWholeDay,
  inOnePiece,
  resolveLocale,
  withRank,
} from "./format"

describe("formatClockTime", () => {
  const instant = new Date("2026-06-15T20:05:00.000Z")

  it.each([true, null] as const)(
    "uses the deterministic 24-hour convention for %s",
    (uses24HourClock) => {
      expect(
        formatClockTime(instant, "en", "Pacific/Noumea", uses24HourClock),
      ).toBe("07:05")
    },
  )

  it("uses localized 12-hour clock text when the device requests it", () => {
    expect(formatClockTime(instant, "en", "Pacific/Noumea", false)).toBe(
      "7:05 AM",
    )
    expect(formatClockTime(instant, "fr", "Pacific/Noumea", false)).toBe(
      "7:05 AM",
    )
  })
})

describe("formatHourStartLabel", () => {
  it.each(["en", "fr"] as const)(
    "uses deterministic 24-hour labels for true and null in %s",
    (locale) => {
      for (const [hour, expected] of [
        [0, "00:00"],
        [8, "08:00"],
        [12, "12:00"],
        [20, "20:00"],
      ] as const) {
        expect(formatHourStartLabel(hour, locale, true)).toBe(expected)
        expect(formatHourStartLabel(hour, locale, null)).toBe(expected)
      }
    },
  )

  it.each(["en", "fr"] as const)(
    "uses 12-hour day periods for false in %s",
    (locale) => {
      expect(
        [0, 8, 12, 20].map((hour) => formatHourStartLabel(hour, locale, false)),
      ).toEqual(["12 AM", "8 AM", "12 PM", "8 PM"])
    },
  )

  it.each([-1, 1.5, 24])("rejects the out-of-domain hour %s", (hour) => {
    expect(() => formatHourStartLabel(hour, "en", true)).toThrow(RangeError)
  })
})

// Fixtures are UTC INSTANTS and every assertion pins an explicit display zone,
// so the suite proves zone re-projection and never depends on the machine TZ
// (spec: zone-aware rendering proven in CI). Pacific/Noumea (UTC+11, no DST) is
// the canonical non-device zone; Europe/Paris (UTC+2 in June) covers the DST'd
// métropole case.

// 09:00 UTC on Monday 2026-06-15 → 11:00 Paris, 20:00 Nouméa.
const monday = new Date("2026-06-15T09:00:00.000Z")

describe("formatShortDay", () => {
  it("has the year, in the display zone", () => {
    expect(formatShortDay(monday, "fr", "Europe/Paris")).toBe(
      "lun. 15 juin 2026",
    )
    const lateEvening = new Date("2026-06-15T23:30:00.000Z")
    expect(formatShortDay(lateEvening, "en", "Pacific/Noumea")).toBe(
      "Tue, Jun 16, 2026",
    )
  })
})

describe("inOnePiece", () => {
  it("lets no line end inside a date", () => {
    const date = inOnePiece("jeu. 29 octobre 2026")
    expect(date.split(" ")).toHaveLength(1)
    expect(date.split("\u00a0")).toEqual(["jeu.", "29", "octobre", "2026"])
  })
})

describe("formatDayOfYear", () => {
  it.each([
    ["2026-12-18", "18 déc. 2026", "Dec 18, 2026"],
    ["2027-01-01", "1er janv. 2027", "Jan 1, 2027"],
  ])("writes %s without its name", (day, fr, en) => {
    const noon = new Date(`${day}T12:00:00.000Z`)
    expect(formatDayOfYear(noon, "fr", "Europe/Paris")).toBe(fr)
    expect(formatDayOfYear(noon, "en", "Europe/Paris")).toBe(en)
    expect(formatDayOfYear(noon, "fr", "UTC")).toBe(fr)
  })
})

describe("formatWholeDay", () => {
  it.each([
    ["2026-10-15", "jeu. 15 octobre 2026", "Thu, Oct 15, 2026"],
    ["2026-10-01", "jeu. 1er octobre 2026", "Thu, Oct 1, 2026"],
    // Not the 21, the 31 or the year.
    ["2026-10-21", "mer. 21 octobre 2026", "Wed, Oct 21, 2026"],
    ["2026-10-31", "sam. 31 octobre 2026", "Sat, Oct 31, 2026"],
  ])("names %s in a sentence", (day, fr, en) => {
    const noon = new Date(`${day}T12:00:00.000Z`)
    expect(formatWholeDay(noon, "fr", "Europe/Paris")).toBe(fr)
    expect(formatWholeDay(noon, "en", "Europe/Paris")).toBe(en)
  })

  it("is the day in the display zone", () => {
    const lateEvening = new Date("2026-09-30T22:30:00.000Z")
    expect(formatWholeDay(lateEvening, "fr", "Europe/Paris")).toBe(
      "jeu. 1er octobre 2026",
    )
    expect(formatWholeDay(lateEvening, "fr", "UTC")).toBe(
      "mer. 30 septembre 2026",
    )
  })
})

describe("formatListedDays", () => {
  const PARIS = "Europe/Paris"
  /** The dates of a list, whose own spaces never end a line. */
  const listed = (...dates: string[]) => dates.map(inOnePiece).join(", ")
  const at = (...times: string[]) => times.map((time) => new Date(time))

  it("names the days without a comma of their own", () => {
    const days = at("2026-10-01T12:00Z", "2026-10-31T12:00Z")
    expect(formatListedDays(days, "fr", PARIS)).toBe(
      listed("jeu. 1er oct.", "sam. 31 oct."),
    )
    expect(formatListedDays(days, "en", PARIS)).toBe(
      listed("Thu Oct 1", "Sat Oct 31"),
    )
    expect(formatListedDays([], "fr", PARIS)).toBe("")
  })

  it("says their years when there are several, in the display zone", () => {
    const days = at("2026-12-31T22:30Z", "2026-12-31T23:30Z")
    expect(formatListedDays(days, "fr", PARIS)).toBe(
      listed("jeu. 31 déc. 2026", "ven. 1er janv. 2027"),
    )
    expect(formatListedDays(days, "en", PARIS)).toBe(
      listed("Thu Dec 31 2026", "Fri Jan 1 2027"),
    )
    expect(formatListedDays(days, "fr", "UTC")).toBe(
      listed("jeu. 31 déc.", "jeu. 31 déc."),
    )
  })
})

describe("formatDayMonth", () => {
  it("formats the Home date in the display zone without the redundant year", () => {
    expect(formatDayMonth(monday, "en", "Europe/Paris")).toBe("Monday 15 June")
    expect(formatDayMonth(monday, "fr", "Europe/Paris")).toBe("lundi 15 juin")
  })

  it("rolls to the zone's next day across its midnight boundary", () => {
    // 23:30Z on the 15th is already 10:30 on the 16th in Nouméa.
    const lateEvening = new Date("2026-06-15T23:30:00.000Z")
    expect(formatDayMonth(lateEvening, "en", "Pacific/Noumea")).toBe(
      "Tuesday 16 June",
    )
  })
})

describe("formatDayHeaderParts", () => {
  it("uppercases the short weekday per locale", () => {
    expect(formatDayHeaderParts(monday, "en", "Europe/Paris").weekday).toBe(
      "MON",
    )
    expect(formatDayHeaderParts(monday, "fr", "Europe/Paris").weekday).toBe(
      "LUN.",
    )
  })

  it("returns the day-of-month number in the display zone", () => {
    expect(formatDayHeaderParts(monday, "en", "Europe/Paris").dayOfMonth).toBe(
      "15",
    )
    // 23:30Z crosses into the 16th in Nouméa.
    const lateEvening = new Date("2026-06-15T23:30:00.000Z")
    expect(
      formatDayHeaderParts(lateEvening, "en", "Pacific/Noumea").dayOfMonth,
    ).toBe("16")
  })

  it.each([
    ["en", "Europe/Paris", "TUE", "16"],
    ["fr", "Europe/Paris", "MAR.", "16"],
    ["en", "Pacific/Noumea", "TUE", "16"],
    ["fr", "Pacific/Noumea", "MAR.", "16"],
  ] as const)(
    "returns compact %s parts at the %s day boundary",
    (locale, zone, weekday, dayOfMonth) => {
      const instant = new Date("2026-06-15T23:30:00.000Z")
      expect(formatDayHeaderParts(instant, locale, zone)).toEqual({
        weekday,
        dayOfMonth,
      })
    },
  )

  it("returns both French weekday and day-of-month without relying on formatToParts", () => {
    // Hermes on Apple platforms (PlatformIntlApple.mm) splits `"lun. 15"` at
    // the period inside `formatToParts`, losing the day number (`dayOfMonth: ""`).
    const partsSpy = jest
      .spyOn(Intl.DateTimeFormat.prototype, "formatToParts")
      .mockReturnValue([
        { type: "weekday", value: "lun" },
        { type: "literal", value: ". 15" },
      ])
    try {
      expect(formatDayHeaderParts(monday, "fr", "Europe/Paris")).toEqual({
        weekday: "LUN.",
        dayOfMonth: "15",
      })
      expect(partsSpy).not.toHaveBeenCalled()
    } finally {
      partsSpy.mockRestore()
    }
  })
})

describe("formatNarrowWeekday", () => {
  const week = Array.from(
    { length: 7 },
    (_, offset) => new Date(Date.UTC(2026, 8, 14 + offset, 12)),
  )

  it("returns the system-language one-letter weekday sequence", () => {
    expect(
      week.map((day) => formatNarrowWeekday(day, "en", "Europe/Paris")),
    ).toEqual(["M", "T", "W", "T", "F", "S", "S"])
    expect(
      week.map((day) => formatNarrowWeekday(day, "fr", "Europe/Paris")),
    ).toEqual(["L", "M", "M", "J", "V", "S", "D"])
  })

  it("resolves the weekday after projecting into the display zone", () => {
    const lateMonday = new Date("2026-09-14T23:30:00.000Z")
    expect(formatNarrowWeekday(lateMonday, "en", "Pacific/Noumea")).toBe("T")
    expect(formatNarrowWeekday(lateMonday, "fr", "Pacific/Noumea")).toBe("M")
  })
})

describe("formatTimeRange / formatTime", () => {
  it("follows an explicit 12-hour device preference, 24-hour otherwise", () => {
    const start = new Date("2026-06-15T07:00:00.000Z")
    const end = new Date("2026-06-15T11:30:00.000Z")
    expect(formatTimeRange(start, end, "en", "Europe/Paris", false)).toBe(
      "9:00 AM – 1:30 PM",
    )
    expect(formatTimeRange(start, end, "en", "Europe/Paris", true)).toBe(
      "09:00 – 13:30",
    )
    expect(formatTimeRange(start, end, "en", "Europe/Paris", null)).toBe(
      "09:00 – 13:30",
    )
  })

  it("uses the event instant for a worldwide compatibility alias", () => {
    const winter = new Date("2026-01-15T12:00:00.000Z")
    const summer = new Date("2026-07-15T12:00:00.000Z")
    expect(formatTime(winter, "en", "US/Eastern")).toBe("07:00")
    expect(formatTime(summer, "en", "US/Eastern")).toBe("08:00")
  })
  it("re-projects the instants into the display zone (24-hour, zero-padded)", () => {
    const start = new Date("2026-06-15T07:00:00.000Z")
    const end = new Date("2026-06-15T11:30:00.000Z")
    expect(formatTimeRange(start, end, "en", "Europe/Paris")).toBe(
      "09:00 – 13:30",
    )
    expect(formatTimeRange(start, end, "fr", "Europe/Paris")).toBe(
      "09:00 – 13:30",
    )
    expect(formatTimeRange(start, end, "en", "Pacific/Noumea")).toBe(
      "18:00 – 22:30",
    )
    expect(formatTime(start, "en", "Europe/Paris")).toBe("09:00")
  })

  it("formats a zone midnight boundary time", () => {
    // 22:00Z = 00:00 Paris (UTC+2 in June).
    const start = new Date("2026-06-14T22:00:00.000Z")
    const end = new Date("2026-06-14T22:45:00.000Z")
    expect(formatTimeRange(start, end, "en", "Europe/Paris")).toBe(
      "00:00 – 00:45",
    )
  })
})

describe("formatEventDateRange", () => {
  // 09:00–10:30 Paris wall clock on Tuesday June 16.
  const start = new Date("2026-06-16T07:00:00.000Z")
  const end = new Date("2026-06-16T08:30:00.000Z")

  it("shows the full date + the HH:mm – HH:mm range for a same-zone-day event (EN)", () => {
    expect(formatEventDateRange(start, end, "en", false, "Europe/Paris")).toBe(
      "Tuesday, June 16th, 2026, 09:00 – 10:30",
    )
  })

  it("shows the locale-appropriate full date (FR)", () => {
    expect(formatEventDateRange(start, end, "fr", false, "Europe/Paris")).toBe(
      "mardi 16 juin 2026, 09:00 – 10:30",
    )
  })

  it("shows both full date-times for a cross-day event", () => {
    const nextDay = new Date("2026-06-16T23:00:00.000Z") // 01:00 Paris, June 17
    expect(
      formatEventDateRange(start, nextDay, "en", false, "Europe/Paris"),
    ).toBe("Tuesday, June 16th, 2026 09:00 – Wednesday, June 17th, 2026 01:00")
  })

  it("formats both shapes on the device's 12-hour clock", () => {
    const nextDay = new Date("2026-06-16T23:00:00.000Z") // 01:00 Paris, June 17
    expect(
      formatEventDateRange(start, nextDay, "en", false, "Europe/Paris", false),
    ).toBe(
      "Tuesday, June 16th, 2026 9:00 AM – Wednesday, June 17th, 2026 1:00 AM",
    )
    expect(
      formatEventDateRange(start, end, "en", false, "Europe/Paris", false),
    ).toBe("Tuesday, June 16th, 2026, 9:00 AM – 10:30 AM")
  })

  it("judges same-day on the ZONE's calendar days, not the device's", () => {
    // 23:30Z – 00:30Z spans UTC midnight, but in Nouméa it is 10:30 – 11:30 on
    // one single day (June 17) — same-day format, next-day date.
    const lateStart = new Date("2026-06-16T23:30:00.000Z")
    const lateEnd = new Date("2026-06-17T00:30:00.000Z")
    expect(
      formatEventDateRange(lateStart, lateEnd, "en", false, "Pacific/Noumea"),
    ).toBe("Wednesday, June 17th, 2026, 10:30 – 11:30")
  })

  describe("all-day events (no time, keyed off the UTC floating day)", () => {
    // A single-day all-day event: UTC midnight start, EXCLUSIVE UTC-midnight end.
    const allDayStart = new Date("2026-05-25T00:00:00.000Z")
    const allDayEnd = new Date("2026-05-26T00:00:00.000Z")

    it("shows one full date with no time (EN)", () => {
      expect(
        formatEventDateRange(
          allDayStart,
          allDayEnd,
          "en",
          true,
          "Europe/Paris",
        ),
      ).toBe("Monday, May 25th, 2026")
    })

    it("does not shift the floating date for a UTC-negative display zone", () => {
      // Tahiti is UTC−10: a zone-projected May 25 midnight would read May 24.
      expect(
        formatEventDateRange(
          allDayStart,
          allDayEnd,
          "en",
          true,
          "Pacific/Tahiti",
        ),
      ).toBe("Monday, May 25th, 2026")
    })

    it("shows the locale-appropriate full date (FR)", () => {
      expect(
        formatEventDateRange(
          allDayStart,
          allDayEnd,
          "fr",
          true,
          "Europe/Paris",
        ),
      ).toBe("lundi 25 mai 2026")
    })

    it("shows a date range for a multi-day all-day event (exclusive end)", () => {
      // May 25 – 27 inclusive = DTEND 05-28 (exclusive); the last covered day is 27.
      const multiEnd = new Date("2026-05-28T00:00:00.000Z")
      expect(
        formatEventDateRange(allDayStart, multiEnd, "en", true, "Europe/Paris"),
      ).toBe("Monday, May 25th, 2026 – Wednesday, May 27th, 2026")
    })

    it("shows the single date for a degenerate zero-duration all-day event", () => {
      // end === start: the max() guard collapses the last day to start, not a
      // backwards "day-before – day" range (parity with the grid mapper's guard).
      expect(
        formatEventDateRange(
          allDayStart,
          allDayStart,
          "en",
          true,
          "Europe/Paris",
        ),
      ).toBe("Monday, May 25th, 2026")
    })
  })
})

describe("formatFullDateTime", () => {
  it("shows the full date + the time in the display zone (EN, 24-hour)", () => {
    const date = new Date("2026-06-15T20:05:00.000Z") // 22:05 Paris
    expect(formatFullDateTime(date, "en", "Europe/Paris")).toBe(
      "Monday, June 15th, 2026 at 22:05",
    )
  })

  it("shows the locale-appropriate full date (FR)", () => {
    const date = new Date("2026-06-14T22:00:00.000Z") // 00:00 Paris, June 15
    expect(formatFullDateTime(date, "fr", "Europe/Paris")).toBe(
      "lundi 15 juin 2026 à 00:00",
    )
  })

  it("follows the device clock: 12-hour when it is off, 24-hour when on", () => {
    const date = new Date("2026-06-15T12:30:00.000Z") // 14:30 Paris
    const twelve = formatFullDateTime(date, "en", "Europe/Paris", false)
    expect(twelve).toMatch(/^Monday, June 15th, 2026 at 2:30\s?PM$/)
    expect(formatFullDateTime(date, "en", "Europe/Paris", true)).toBe(
      "Monday, June 15th, 2026 at 14:30",
    )
    expect(formatFullDateTime(date, "en", "Europe/Paris", null)).toBe(
      "Monday, June 15th, 2026 at 14:30",
    )
  })
})

describe("formatFullDay", () => {
  it("shows the full localized date in the display zone", () => {
    expect(formatFullDay(monday, "en", "Europe/Paris")).toBe(
      "Monday, June 15th, 2026",
    )
    expect(formatFullDay(monday, "fr", "Europe/Paris")).toBe(
      "lundi 15 juin 2026",
    )
  })
})

describe("formatMonthYear", () => {
  const day = new Date("2026-07-05T10:00:00.000Z")

  it("shows the standalone month + year (EN)", () => {
    expect(formatMonthYear(day, "en", "Europe/Paris")).toBe("July 2026")
  })

  it("shows the locale-appropriate month + year (FR)", () => {
    expect(formatMonthYear(day, "fr", "Europe/Paris")).toBe("juillet 2026")
  })

  it("provides a localized compact title for large text", () => {
    expect(formatCompactMonthYear(day, "en", "Europe/Paris")).toBe("Jul 2026")
    expect(formatCompactMonthYear(day, "fr", "Europe/Paris")).toBe("juil. 2026")
  })

  it("rolls the month across the zone's month boundary", () => {
    // 23:30Z on July 31 is already August 1 in Nouméa.
    const monthEdge = new Date("2026-07-31T23:30:00.000Z")
    expect(formatMonthYear(monthEdge, "en", "Pacific/Noumea")).toBe(
      "August 2026",
    )
  })
})

describe("formatShortDateTime", () => {
  const date = new Date("2026-06-15T07:30:00.000Z")

  it.each([true, null] as const)(
    "shows a 24-hour compact date + time in the display zone for %s",
    (uses24HourClock) => {
      expect(
        formatShortDateTime(date, "en", "Europe/Paris", uses24HourClock),
      ).toBe("15 Jun 09:30")
      expect(
        formatShortDateTime(date, "fr", "Europe/Paris", uses24HourClock),
      ).toBe("15 juin 09:30")
      expect(
        formatShortDateTime(date, "en", "Pacific/Noumea", uses24HourClock),
      ).toBe("15 Jun 18:30")
      expect(
        formatShortDateTime(date, "fr", "Pacific/Noumea", uses24HourClock),
      ).toBe("15 juin 18:30")
    },
  )

  it("shows a 12-hour time on a 12-hour device", () => {
    expect(formatShortDateTime(date, "en", "Europe/Paris", false)).toBe(
      "15 Jun 9:30 AM",
    )
    expect(formatShortDateTime(date, "fr", "Europe/Paris", false)).toBe(
      "15 juin 9:30 AM",
    )
    expect(formatShortDateTime(date, "en", "Pacific/Noumea", false)).toBe(
      "15 Jun 6:30 PM",
    )
    expect(formatShortDateTime(date, "fr", "Pacific/Noumea", false)).toBe(
      "15 juin 6:30 PM",
    )
  })
})

describe("resolveLocale", () => {
  it("maps any fr* language tag to FR", () => {
    expect(resolveLocale("fr")).toBe("fr")
    expect(resolveLocale("fr-FR")).toBe("fr")
  })

  it("maps everything else to EN", () => {
    expect(resolveLocale("en")).toBe("en")
    expect(resolveLocale("en-US")).toBe("en")
    expect(resolveLocale("de")).toBe("en")
  })
})

describe("the first of a month", () => {
  const PARIS = "Europe/Paris"
  // Thursday 1 October 2026, 18:30 to 20:00 in Paris.
  const start = new Date("2026-10-01T16:30:00.000Z")
  const end = new Date("2026-10-01T18:00:00.000Z")
  const allDay = new Date("2026-10-01T00:00:00.000Z")
  const nextDay = new Date("2026-10-02T00:00:00.000Z")
  const nextMonth = new Date("2026-11-02T00:00:00.000Z")

  it("has its rank in each French date, and never in an hour", () => {
    expect(formatFullDay(start, "fr", PARIS)).toBe("jeudi 1er octobre 2026")
    expect(formatDayMonth(start, "fr", PARIS)).toBe("jeudi 1er octobre")
    expect(formatShortDay(start, "fr", PARIS)).toBe("jeu. 1er oct. 2026")
    expect(formatFullDateTime(start, "fr", PARIS)).toBe(
      "jeudi 1er octobre 2026 à 18:30",
    )
    expect(
      formatShortDateTime(new Date("2026-10-01T11:01:00Z"), "fr", PARIS, false),
    ).toMatch(/^1er oct\. 1:01\sPM$/u)
    expect(formatEventDateRange(start, end, "fr", false, PARIS)).toBe(
      "jeudi 1er octobre 2026, 18:30 – 20:00",
    )
    expect(formatEventDateRange(start, nextMonth, "fr", false, PARIS)).toBe(
      "jeudi 1er octobre 2026 18:30 – lundi 2 novembre 2026 01:00",
    )
  })

  it.each([PARIS, "Pacific/Honolulu", "Pacific/Noumea"])(
    "has it for whole days too, read in %s",
    (zone) => {
      const range = (until: Date) =>
        formatEventDateRange(allDay, until, "fr", true, zone)
      expect(range(nextDay)).toBe("jeudi 1er octobre 2026")
      expect(range(nextMonth)).toBe(
        "jeudi 1er octobre 2026 – dimanche 1er novembre 2026",
      )
    },
  )

  it("has it when the number closes the text", () => {
    expect(formatDayAs(start, "EEE d", "fr", PARIS)).toBe("jeu. 1er")
    expect(withRank("1 oct. 2026 à 01:01", "fr")).toBe("1er oct. 2026 à 01:01")
  })

  it("is the number alone in the header of a day", () => {
    expect(formatDayHeaderParts(start, "fr", PARIS).dayOfMonth).toBe("1")
  })

  it("does not touch another day, nor English", () => {
    for (const [day, text] of [
      ["2026-10-11", "dimanche 11 octobre 2026"],
      ["2026-10-21", "mercredi 21 octobre 2026"],
      ["2026-10-31", "samedi 31 octobre 2026"],
    ] as const)
      expect(formatFullDay(new Date(`${day}T12:00:00Z`), "fr", PARIS)).toBe(
        text,
      )
    expect(formatDayMonth(start, "en", PARIS)).toBe("Thursday 1 October")
    expect(formatFullDay(start, "en", PARIS)).toBe(
      "Thursday, October 1st, 2026",
    )
  })
})
