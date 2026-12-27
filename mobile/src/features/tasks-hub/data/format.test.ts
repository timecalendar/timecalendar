import { normalizeSubjectKey } from "@timecalendar/client-core/subjects"

import { dateOnlyEvent, timedEvent } from "@/test-support/tasks-hub-fixtures"

import {
  countdownLabel,
  eventWhen,
  formatShortDay,
  joinParts,
  savedClassWhen,
} from "./format"

const ZONE = "Europe/Paris"
const NOW = new Date("2026-12-14T09:00:00Z")

describe("formatShortDay", () => {
  it("formats a capitalized short weekday and day in French and English", () => {
    const event = timedEvent(
      "a",
      "2026-12-14T07:30:00Z",
      "2026-12-14T09:30:00Z",
    )
    expect(formatShortDay(event, "fr", ZONE)).toBe("Lun 14")
    expect(formatShortDay(event, "en", ZONE)).toBe("Mon 14")
  })

  it("uses the display zone for a timed event", () => {
    // 23:30Z on Monday is Tuesday in Paris.
    const event = timedEvent(
      "a",
      "2026-12-14T23:30:00Z",
      "2026-12-15T00:30:00Z",
    )
    expect(formatShortDay(event, "en", ZONE)).toBe("Tue 15")
  })

  it("uses the floating day of an all-day event", () => {
    const event = dateOnlyEvent("a", "2026-12-16", "2026-12-17")
    expect(formatShortDay(event, "fr", "Pacific/Honolulu")).toBe("Mer 16")
  })
})

describe("countdownLabel", () => {
  it("maps each countdown kind to its key", () => {
    expect(countdownLabel({ kind: "today" })).toEqual({
      key: "tasksHub.countdown.today",
    })
    expect(countdownLabel({ kind: "tomorrow" })).toEqual({
      key: "tasksHub.countdown.tomorrow",
    })
    expect(countdownLabel({ kind: "days", days: 3 })).toEqual({
      key: "tasksHub.countdown.days",
      count: 3,
    })
  })
})

describe("eventWhen", () => {
  it("omits the day for an event today and keeps the start time", () => {
    const event = timedEvent(
      "a",
      "2026-12-14T12:30:00Z",
      "2026-12-14T14:00:00Z",
    )
    expect(eventWhen(event, NOW, "fr", ZONE, true)).toEqual({
      day: undefined,
      time: "13:30",
    })
  })

  it("names the day of another day's event and follows the 12-hour clock", () => {
    const event = timedEvent(
      "a",
      "2026-12-15T12:30:00Z",
      "2026-12-15T14:00:00Z",
    )
    const when = eventWhen(event, NOW, "en", ZONE, false)
    expect(when.day).toBe("Tue 15")
    expect(when.time).toMatch(/^1:30\sPM$/)
  })

  it("has no time for an all-day event, and no day when it is today", () => {
    expect(
      eventWhen(
        dateOnlyEvent("a", "2026-12-14", "2026-12-15"),
        NOW,
        "fr",
        ZONE,
        true,
      ),
    ).toEqual({
      day: undefined,
      time: undefined,
    })
    expect(
      eventWhen(
        dateOnlyEvent("a", "2026-12-16", "2026-12-17"),
        NOW,
        "fr",
        ZONE,
        true,
      ).day,
    ).toBe("Mer 16")
  })
})

describe("joinParts", () => {
  it("joins present parts with a middle dot", () => {
    expect(joinParts(["TD BDD", undefined, "13:30", "", "Salle 204"])).toBe(
      "TD BDD, 13:30, Salle 204",
    )
  })
})

describe("savedClassWhen", () => {
  const when = (start: string | null, end: string | null) =>
    savedClassWhen(
      {
        uid: "C-1",
        title: "TD",
        titleKey: normalizeSubjectKey("TD"),
        start,
        end,
        location: null,
        calendarId: "cal-1",
        hadTwin: false,
      },
      NOW,
      "fr",
      ZONE,
      true,
    )

  it("gives the day and the time in the zone of the student", () => {
    expect(when("2026-12-17T23:30:00Z", "2026-12-18T01:30:00Z")).toEqual({
      day: "Ven 18 déc.",
      time: "00:30",
    })
  })

  it("gives the year when it is another one", () => {
    expect(when("2025-12-17T07:30:00Z", "2025-12-17T09:30:00Z").day).toBe(
      "Mer 17 déc. 2025",
    )
  })

  it("writes the first of a month with its rank", () => {
    expect(when("2026-10-01T06:30:00Z", "2026-10-01T08:30:00Z").day).toBe(
      "Jeu 1er oct.",
    )
  })

  it("gives a whole day without a time, on its own day", () => {
    expect(when("2026-12-17T00:00:00Z", "2026-12-18T00:00:00Z")).toEqual({
      day: "Jeu 17 déc.",
      time: undefined,
    })
  })

  it("gives nothing when the class is unknown or has no date", () => {
    const nothing = { day: undefined, time: undefined }
    expect(savedClassWhen(null, NOW, "fr", ZONE, true)).toEqual(nothing)
    expect(when(null, null)).toEqual(nothing)
  })
})

it("writes the first of a month with its rank, in French only", () => {
  const event = dateOnlyEvent("a", "2027-01-01", "2027-01-02")
  expect(formatShortDay(event, "fr", ZONE)).toBe("Ven 1er")
  expect(formatShortDay(event, "en", ZONE)).toBe("Fri 1")
})
