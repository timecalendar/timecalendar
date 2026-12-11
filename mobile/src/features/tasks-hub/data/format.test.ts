import { dateOnlyEvent, timedEvent } from "@/test-support/tasks-hub-fixtures"

import { countdownLabel, eventWhen, formatShortDay, joinParts } from "./format"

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
