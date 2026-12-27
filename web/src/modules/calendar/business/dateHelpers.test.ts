import { describe, expect, it } from "vitest"
import type { CalendarEventData } from "../types"
import {
  allDayDateKey,
  computeSlotWindow,
  computeWorkWeekHiddenDays,
  eventsByDay,
  findWeekWithEvents,
  formatClassDate,
  formatCountdown,
  formatDateRange,
  formatDayHeading,
  formatDuration,
  formatToolbarTitle,
  formatViewTitle,
  shiftAnchor,
  viewRange,
  weekRange,
} from "./dateHelpers"

// Dates are built in local time, so the assertions hold in any time zone.
const local = (day: number, hours = 0, minutes = 0, month = 11, year = 2026) =>
  new Date(year, month, day, hours, minutes)

const timed = (start: Date, end: Date, uid = "e"): CalendarEventData => ({
  uid,
  title: "Cours",
  start: start.toISOString(),
  end: end.toISOString(),
  allDay: false,
  type: "cm",
  color: "#3B82F6",
  location: null,
  description: null,
  teachers: [],
  tags: [],
  canceled: false,
})

const allDay = (isoDay: string, isoNextDay: string): CalendarEventData => ({
  ...timed(local(1), local(1)),
  allDay: true,
  start: `${isoDay}T00:00:00.000Z`,
  end: `${isoNextDay}T00:00:00.000Z`,
})

// Monday 7 December 2026 … Sunday 13 December 2026.
const FRIDAY = local(11, 12)

describe("weeks and ranges", () => {
  it("starts weeks on Monday", () => {
    expect(weekRange(FRIDAY)).toEqual({ start: local(7), end: local(14) })
    expect(weekRange(local(13, 23))).toEqual({
      start: local(7),
      end: local(14),
    })
    expect(viewRange("day", FRIDAY)).toEqual({
      start: local(11),
      end: local(12),
    })
  })

  it("moves a week at a time, or a day in day view", () => {
    expect(shiftAnchor("workWeek", FRIDAY, 1)).toEqual(local(18, 12))
    expect(shiftAnchor("agenda", FRIDAY, -1)).toEqual(local(4, 12))
    expect(shiftAnchor("day", FRIDAY, -1)).toEqual(local(10, 12))
  })

  it("reads all-day UTC midnights as calendar dates", () => {
    expect(allDayDateKey("2026-12-12T00:00:00.000Z")).toBe("2026-12-12")
    expect(allDayDateKey("2026-12-12T00:00:00Z")).toBe("2026-12-12")
  })
})

describe("computeWorkWeekHiddenDays", () => {
  it("hides the weekend by default", () => {
    expect(computeWorkWeekHiddenDays([], FRIDAY)).toEqual([0, 6])
    expect(
      computeWorkWeekHiddenDays([timed(local(9, 8), local(9, 10))], FRIDAY),
    ).toEqual([0, 6])
  })

  it("shows Saturday when an event touches it", () => {
    expect(
      computeWorkWeekHiddenDays([timed(local(12, 9), local(12, 12))], FRIDAY),
    ).toEqual([0])
  })

  it("shows Saturday for a Friday event that runs past midnight", () => {
    expect(
      computeWorkWeekHiddenDays([timed(local(11, 22), local(12, 1))], FRIDAY),
    ).toEqual([0])
  })

  it("keeps Saturday hidden when a Friday event ends exactly at midnight", () => {
    expect(
      computeWorkWeekHiddenDays([timed(local(11, 22), local(12, 0))], FRIDAY),
    ).toEqual([0, 6])
  })

  it("shows the whole week when an event touches Sunday", () => {
    expect(
      computeWorkWeekHiddenDays([timed(local(13, 14), local(13, 16))], FRIDAY),
    ).toEqual([])
    expect(
      computeWorkWeekHiddenDays([allDay("2026-12-13", "2026-12-14")], FRIDAY),
    ).toEqual([])
  })

  it("ignores weekend events of other weeks", () => {
    expect(
      computeWorkWeekHiddenDays([timed(local(19, 9), local(19, 12))], FRIDAY),
    ).toEqual([0, 6])
  })
})

describe("computeSlotWindow", () => {
  const week = weekRange(FRIDAY)

  it("defaults to 07:30–20:30", () => {
    expect(computeSlotWindow([timed(local(8, 9), local(8, 11))], week)).toEqual(
      { slotMinTime: "07:30:00", slotMaxTime: "20:30:00" },
    )
  })

  it("widens to the nearest half hour around early and late events", () => {
    expect(
      computeSlotWindow(
        [
          timed(local(8, 7, 15), local(8, 9)),
          timed(local(9, 19), local(9, 21, 10)),
        ],
        week,
      ),
    ).toEqual({ slotMinTime: "07:00:00", slotMaxTime: "21:30:00" })
  })

  it("clips events crossing midnight to each visible day", () => {
    expect(
      computeSlotWindow([timed(local(11, 22), local(12, 1))], week),
    ).toEqual({ slotMinTime: "00:00:00", slotMaxTime: "24:00:00" })
  })

  it("ignores all-day events and events outside the range", () => {
    expect(
      computeSlotWindow(
        [allDay("2026-12-09", "2026-12-10"), timed(local(15, 5), local(15, 6))],
        week,
      ),
    ).toEqual({ slotMinTime: "07:30:00", slotMaxTime: "20:30:00" })
  })
})

describe("findWeekWithEvents", () => {
  it("jumps to the next week with an event", () => {
    const events = [
      timed(local(1, 9), local(1, 10)),
      timed(local(30, 9), local(30, 10)),
      timed(local(23, 9), local(23, 10)),
    ]
    expect(findWeekWithEvents(events, FRIDAY)).toEqual(local(21))
  })

  it("falls back to the latest earlier week, then to null", () => {
    const events = [
      timed(local(1, 9), local(1, 10)),
      timed(local(17, 9), local(17, 10), "e2"),
    ]
    expect(findWeekWithEvents(events, local(28))).toEqual(local(14))
    expect(findWeekWithEvents([], FRIDAY)).toBeNull()
  })

  it("stays on the current week when it already has events", () => {
    expect(
      findWeekWithEvents([timed(local(9, 9), local(9, 10))], FRIDAY),
    ).toEqual(local(7))
  })
})

describe("French formatting", () => {
  it("formats date ranges compactly", () => {
    expect(formatDateRange(local(7), local(11))).toBe("7 – 11 déc. 2026")
    expect(formatDateRange(local(30, 0, 0, 10), local(6))).toBe(
      "30 nov. – 6 déc. 2026",
    )
    expect(formatDateRange(local(28), local(3, 0, 0, 0, 2027))).toBe(
      "28 déc. – 3 janv. 2027",
    )
  })

  it("titles each view", () => {
    expect(formatViewTitle("workWeek", FRIDAY, [0, 6])).toBe("7 – 11 déc. 2026")
    expect(formatViewTitle("workWeek", FRIDAY, [0])).toBe("7 – 12 déc. 2026")
    expect(formatViewTitle("week", FRIDAY)).toBe("7 – 13 déc. 2026")
    expect(formatViewTitle("day", FRIDAY)).toBe("Vendredi 11 décembre 2026")
  })

  it("formats durations, day headings and countdowns", () => {
    expect(formatDuration(local(8, 8), local(8, 10))).toBe("2h00")
    expect(formatDuration(local(8, 8), local(8, 9, 30))).toBe("1h30")
    expect(formatDuration(local(8, 8), local(8, 8, 45))).toBe("45 min")

    expect(formatDayHeading(local(11), FRIDAY)).toBe("Aujourd'hui")
    expect(formatDayHeading(local(12), FRIDAY)).toBe("Demain")
    expect(formatDayHeading(local(14), FRIDAY)).toBe("Lundi 14 décembre")

    expect(formatCountdown(local(11, 12, 25), FRIDAY)).toBe("Dans 25 min")
    expect(formatCountdown(local(11, 14, 5), FRIDAY)).toBe("Dans 2 h 05")
    expect(formatCountdown(local(12, 8, 30), FRIDAY)).toBe("Demain à 08:30")
    expect(formatCountdown(local(14, 8, 30), FRIDAY)).toBe(
      "Lun. 14 déc. à 08:30",
    )
  })
})

describe("formatToolbarTitle", () => {
  const monday = local(14, 9)
  it("shows the short month on phones and the week for their agenda", () => {
    expect(formatToolbarTitle("day", monday, [], true)).toBe("Déc. 2026")
    expect(formatToolbarTitle("agenda", monday, [], true)).toBe(
      "14 – 20 déc. 2026",
    )
  })

  it("drops an empty weekend from the 5-day title on desktop", () => {
    expect(formatToolbarTitle("workWeek", monday, [], false)).toBe(
      "14 – 18 déc. 2026",
    )
    const saturday = timed(local(19, 9), local(19, 10))
    expect(formatToolbarTitle("workWeek", monday, [saturday], false)).toBe(
      "14 – 19 déc. 2026",
    )
    expect(formatToolbarTitle("week", monday, [], false)).toBe(
      "14 – 20 déc. 2026",
    )
  })
})

describe("eventsByDay", () => {
  it("clips events to each day, all-day first, then by start", () => {
    const late = timed(local(14, 14), local(14, 16), "late")
    const early = timed(local(14, 8), local(14, 10), "early")
    const overnight = timed(local(14, 22), local(15, 2), "night")
    const allDay: CalendarEventData = {
      ...timed(local(14), local(15), "all"),
      allDay: true,
      start: "2026-12-14T00:00:00.000Z",
      end: "2026-12-15T00:00:00.000Z",
    }
    const days = eventsByDay([late, early, overnight, allDay], {
      start: local(14),
      end: local(16),
    })
    expect(days).toHaveLength(2)
    expect(days[0]!.items.map((item) => item.event.uid)).toEqual([
      "all",
      "early",
      "late",
      "night",
    ])
    expect(days[0]!.items[3]!.end).toEqual(local(15))
    expect(days[1]!.items.map((item) => item.event.uid)).toEqual(["night"])
    expect(days[1]!.items[0]!.start).toEqual(local(15))
  })
})

it("has the day of a class in the language of the page", () => {
  const time = { start: "2026-12-14T08:30:00", end: "2026-12-14T10:00:00" }
  expect(formatClassDate(time)).toBe("Lun. 14 déc. 2026, 08:30 – 10:00")
  expect(formatClassDate(time, "en")).toBe("Mon, Dec 14, 2026, 08:30 – 10:00")
  expect(formatClassDate({ ...time, allDay: true }, "en")).toBe(
    "Mon, Dec 14, 2026",
  )
})
