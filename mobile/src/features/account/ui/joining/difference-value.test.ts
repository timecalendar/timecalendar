import type { Json } from "@timecalendar/client-core/sync"

import i18n from "@/i18n"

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
  ["repeat", { pattern: "laterPattern" }, "Different"],
  ["partOf", "3f0a4f0e-7f0b-4d44-9c39-0c7a5a5f1e01", "Different"],
])("tells %s %j as %s", (field, value, text) => {
  expect(getValueText({ field }, value, format)).toBe(text)
})

it("names the fields, and a field of a newer version", () => {
  expect(getFieldName("color", i18n.t)).toBe("Colour")
  expect(getFieldName("later", i18n.t)).toBe("Other information")
})
