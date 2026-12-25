import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import type { CalendarEventData } from "../types"
import { computeSlotWindow, viewRange } from "./dateHelpers"

// The hours of the grid are those of the clock on the wall, also on the two days
// of the year that have 23 or 25 hours.

beforeAll(() => void vi.stubEnv("TZ", "Europe/Paris"))
afterAll(() => void vi.unstubAllEnvs())

const timed = (start: string, end: string): CalendarEventData => ({
  uid: "e",
  title: "Cours",
  start: new Date(start).toISOString(),
  end: new Date(end).toISOString(),
  allDay: false,
  type: "cm",
  color: "#0EA5E9",
  location: null,
  description: null,
  teachers: [],
  tags: [],
  canceled: false,
})
/** The hours of the day view, from what the clock shows. */
const hoursOf = (day: string, start: string, end: string) => {
  const { slotMinTime, slotMaxTime } = computeSlotWindow(
    [timed(start, end)],
    viewRange("day", new Date(`${day}T12:00:00`)),
  )
  return [slotMinTime.slice(0, 5), slotMaxTime.slice(0, 5)]
}

describe("the hours of the grid", () => {
  it("are read in Paris", () => {
    const hoursIn = (from: string, to: string) =>
      (Date.parse(`${to}T00:00:00`) - Date.parse(`${from}T00:00:00`)) /
      3_600_000
    expect(new Date("2027-03-28T00:00:00").getTimezoneOffset()).toBe(-60)
    expect(hoursIn("2027-03-28", "2027-03-29")).toBe(23)
    expect(hoursIn("2027-10-31", "2027-11-01")).toBe(25)
  })

  it.each(["2027-03-28", "2027-10-31", "2027-06-15"])(
    "hold an early and a late event of %s",
    (day) => {
      expect(hoursOf(day, `${day}T06:00:00`, `${day}T07:00:00`)).toEqual([
        "06:00",
        "20:30",
      ])
      expect(hoursOf(day, `${day}T21:00:00`, `${day}T22:10:00`)).toEqual([
        "07:30",
        "22:30",
      ])
    },
  )

  it.each([
    ["2027-03-28", "2027-03-29"],
    ["2027-10-31", "2027-11-01"],
    ["2027-06-15", "2027-06-16"],
  ])("hold an event from %s that ends after midnight", (day, next) => {
    const event = [`${day}T22:30:00`, `${next}T01:00:00`] as const
    expect(hoursOf(day, ...event)).toEqual(["07:30", "24:00"])
    expect(hoursOf(next, ...event)).toEqual(["00:00", "20:30"])
  })

  it.each([
    ["2027-03-27", "2027-03-28"],
    ["2027-10-30", "2027-10-31"],
  ])(
    "hold an event from %s that ends on the day of the change",
    (day, next) => {
      const event = [`${day}T22:30:00`, `${next}T04:00:00`] as const
      expect(hoursOf(day, ...event)).toEqual(["07:30", "24:00"])
      expect(hoursOf(next, ...event)).toEqual(["00:00", "20:30"])
    },
  )
})
