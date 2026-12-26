import type { Json } from "@timecalendar/client-core/sync"

import i18n from "@/i18n"
import { BASKET_RULE } from "@/test-support/weekly-series"

import { getFieldName, getValueText } from "./difference-value"

const format = {
  t: i18n.t,
  locale: "en",
  zone: "Europe/Paris",
  uses24HourClock: true,
} as const

const CLASS = {
  uid: "a",
  title: "Algebra",
  start: "2026-12-15T08:00:00Z",
}

it.each<[field: string, value: Json, text: string]>([
  ["title", "Maths", "Maths"],
  ["note", null, "Empty"],
  ["note", "", "Empty"],
  ["color", "#c62828", "Red"],
  ["color", "#E91E63", "Pink"],
  ["color", "#123456", "Other colour (#123456)"],
  ["exam", "yes", "Counts as an exam"],
  ["exam", "no", "Does not count as an exam"],
  ["hidden", true, "Hidden"],
  ["hidden", false, "Shown"],
  ["visible", true, "Shown"],
  ["visible", false, "Hidden"],
  ["done", true, "Done"],
  ["done", false, "To do"],
  [
    "time",
    { startsAt: "2026-03-20T13:00:00Z", endsAt: "2026-03-20T13:30:00Z" },
    "Friday, March 20th, 2026, 14:00 – 14:30",
  ],
  ["time", { startsAt: "soon" }, "Different"],
  ["owner", { class: CLASS }, "Algebra, Tuesday, December 15th, 2026 at 09:00"],
  ["owner", { personalEvent: "3f0a" }, "Different"],
  ["later", 3, "Different"],
  ["repeat", BASKET_RULE, "Every Thursday until Dec 17, 2026"],
  [
    "repeat",
    { pattern: "laterPattern" },
    "This version does not support this repeat",
  ],
  ["partOf", { event: "3f0a", day: "2026-10-27" }, "Different"],
])("tells %s %j as %s", (field, value, text) => {
  expect(getValueText({ kind: "personalEvent", field }, value, format)).toBe(
    text,
  )
})

it("says yes or no of a date that was removed or changed", () => {
  const mark = { kind: "dateMark", field: "hidden" } as const
  expect(getValueText(mark, true, format)).toBe("Yes")
  expect(getValueText(mark, false, format)).toBe("No")
})

it("names a date that was removed or changed, with the day when it is known", () => {
  const mark = { kind: "dateMark", field: "hidden" } as const
  // Friday in Paris, still Thursday in UTC.
  const startsAt = new Date("2026-11-05T23:30:00Z")
  const nameOf = (isReplaced: boolean, day: Date | null) =>
    getFieldName(mark, { isReplaced, startsAt: day }, format)
  expect(nameOf(false, startsAt)).toBe("Deleted date: Fri, Nov 6, 2026")
  expect(nameOf(true, startsAt)).toBe("Changed date: Fri, Nov 6, 2026")
  expect(nameOf(false, null)).toBe("Deleted date")
  expect(nameOf(true, null)).toBe("Changed date")
  expect(getFieldName(mark, undefined, format)).toBe("Deleted date")
})

it("names the fields, and a field of a newer version", () => {
  const nameOf = (field: string) =>
    getFieldName({ kind: "personalEvent", field }, undefined, format)
  expect(nameOf("color")).toBe("Colour")
  expect(nameOf("repeat")).toBe("Repeat")
  expect(nameOf("partOf")).toBe("Repeat")
  expect(nameOf("later")).toBe("Other information")
})
