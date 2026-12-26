import {
  formatActivityDay,
  formatActivityMetaDate,
  formatActivityRange,
  formatActivitySyncTime,
  isPreviousZoneDay,
  isSameZoneDay,
} from "./activity-format"

const NOW = new Date("2026-12-18T12:00:00.000Z")

const EN_LABELS = {
  today: (time: string) => `Today at ${time}`,
  yesterday: (time: string) => `Yesterday at ${time}`,
  date: (day: string, time: string) => `${day} at ${time}`,
}

const FR_LABELS = {
  today: (time: string) => `Aujourd’hui à ${time}`,
  yesterday: (time: string) => `Hier à ${time}`,
  date: (day: string, time: string) => `${day} à ${time}`,
}

describe("activity-format", () => {
  it("omits the current year and includes different years in EN and FR", () => {
    const sameYear = new Date("2026-12-18T10:00:00.000Z")
    const nextYear = new Date("2027-03-18T09:30:00.000Z")

    expect(formatActivityDay(sameYear, "en", "UTC", NOW)).toBe("Fri 18 Dec")
    expect(formatActivityDay(sameYear, "fr", "UTC", NOW)).toBe("ven. 18 déc.")
    expect(formatActivityDay(nextYear, "en", "UTC", NOW)).toBe(
      "Thu 18 Mar 2027",
    )
    expect(formatActivityDay(nextYear, "fr", "UTC", NOW)).toBe(
      "jeu. 18 mars 2027",
    )
  })

  it("projects days across timezones cleanly", () => {
    const lateUtc = new Date("2026-12-18T23:30:00.000Z")
    // In Europe/Paris (+01:00 in winter), 23:30 UTC is Dec 19 00:30.
    expect(formatActivityDay(lateUtc, "en", "Europe/Paris", NOW)).toBe(
      "Sat 19 Dec",
    )
    expect(isSameZoneDay(lateUtc, NOW, "UTC")).toBe(true)
    expect(isSameZoneDay(lateUtc, NOW, "Europe/Paris")).toBe(false)
  })

  it("handles yesterday across spring-forward and fall-back DST boundaries", () => {
    // 2026-03-29 Europe/Paris clocks spring forward (23h day).
    const dstNow = new Date("2026-03-29T10:00:00.000Z")
    const dstYesterday = new Date("2026-03-28T15:00:00.000Z")
    expect(isPreviousZoneDay(dstYesterday, dstNow, "Europe/Paris")).toBe(true)

    // 2026-10-25 Europe/Paris clocks fall back (25h day).
    const fallNow = new Date("2026-10-25T10:00:00.000Z")
    const fallYesterday = new Date("2026-10-24T21:30:00.000Z")
    expect(isPreviousZoneDay(fallYesterday, fallNow, "Europe/Paris")).toBe(true)
  })

  it("formats sync timestamps relative to now with 24h and 12h clocks", () => {
    const today = new Date("2026-12-18T13:25:00.000Z")
    const yesterday = new Date("2026-12-17T18:10:00.000Z")
    const older = new Date("2026-12-11T13:25:00.000Z")

    expect(
      formatActivitySyncTime(today, "en", "UTC", true, NOW, EN_LABELS),
    ).toBe("Today at 13:25")
    expect(
      formatActivitySyncTime(yesterday, "fr", "UTC", true, NOW, FR_LABELS),
    ).toBe("Hier à 18:10")
    expect(
      formatActivitySyncTime(older, "fr", "UTC", true, NOW, FR_LABELS),
    ).toBe("ven. 11 déc. à 13:25")

    const clock12 = formatActivitySyncTime(
      today,
      "en",
      "UTC",
      false,
      NOW,
      EN_LABELS,
    )
    expect(clock12).toMatch(/^Today at 1:25\sPM$/)
  })

  it("splits same-day metadata cleanly and avoids median dots", () => {
    const start = new Date("2026-12-18T10:00:00.000Z")
    const sameDayEnd = new Date("2026-12-18T12:00:00.000Z")
    const crossDayEnd = new Date("2026-12-19T01:00:00.000Z")

    const sameMeta = formatActivityMetaDate(
      start,
      sameDayEnd,
      "fr",
      "UTC",
      true,
      NOW,
    )
    expect(sameMeta).toEqual({ day: "ven. 18 déc.", time: "10:00 – 12:00" })

    const crossMeta = formatActivityMetaDate(
      start,
      crossDayEnd,
      "en",
      "UTC",
      true,
      NOW,
    )
    expect(crossMeta).toEqual({
      day: "Fri 18 Dec 10:00 – Sat 19 Dec 01:00",
      time: null,
    })

    const range = formatActivityRange(start, sameDayEnd, "fr", "UTC", true, NOW)
    expect(range).toBe("ven. 18 déc., 10:00 – 12:00")
    expect(range).not.toContain("·")
    expect(sameMeta.day).not.toContain("·")
    expect(crossMeta.day).not.toContain("·")
  })
})

it("writes the first of a month with its rank, in French only", () => {
  const first = new Date("2026-12-01T10:00:00.000Z")
  expect(formatActivityDay(first, "fr", "UTC", NOW)).toBe("mar. 1er déc.")
  expect(formatActivityDay(first, "en", "UTC", NOW)).toBe("Tue 1 Dec")
})
