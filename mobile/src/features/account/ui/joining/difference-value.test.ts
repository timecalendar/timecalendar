import type { DateDifference, Json } from "@timecalendar/client-core/sync"

import i18n from "@/i18n"
import { BASKET_RULE } from "@/test-support/weekly-series"

import { getDateValue, getFieldName, getValueText } from "./difference-value"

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
  expect(getValueText(field, value, format)).toBe(text)
})

it.each<[DateDifference["question"], DateDifference["onDevice"], string]>([
  ["removed", "removed", "Yes"],
  ["removed", "shown", "No"],
  ["changed", "changed", "Yes"],
  ["changed", "shown", "No"],
  [null, "changed", "Changed"],
  [null, "removed", "Deleted"],
])("answers %s with %s: %s", (question, state, text) => {
  const date = { startsAt: null, question, onDevice: state, inAccount: state }
  expect(getDateValue(date, "onDevice", i18n.t)).toBe(text)
  expect(getDateValue(date, "inAccount", i18n.t)).toBe(text)
})

it.each<[DateDifference["question"], string]>([
  ["removed", "Deleted date"],
  ["changed", "Changed date"],
  [null, "Date"],
])("names a date, %s, with its day when it is known", (question, name) => {
  const nameOf = (startsAt: string | null) =>
    getFieldName(
      {
        field: "hidden",
        date: { startsAt, question, onDevice: "removed", inAccount: "changed" },
      },
      format,
    )
  // Friday in Paris, still Thursday in UTC.
  expect(nameOf("2026-11-05T23:30:00Z")).toBe(`${name}: Fri, Nov 6, 2026`)
  expect(nameOf(null)).toBe(name)
})

it("names the fields, and a field of a newer version", () => {
  const nameOf = (field: string) => getFieldName({ field }, format)
  expect(nameOf("color")).toBe("Colour")
  expect(nameOf("repeat")).toBe("Repeat")
  expect(nameOf("partOf")).toBe("Repeat")
  expect(nameOf("later")).toBe("Other information")
})
