import { dayLabel } from "./day-label"

const NOW = new Date("2026-12-11T12:00:00.000Z") // Friday
const PARIS = "Europe/Paris"

describe("dayLabel", () => {
  it("names today, tomorrow and yesterday in the display zone", () => {
    expect(
      dayLabel(new Date("2026-12-11T20:00:00.000Z"), false, NOW, "fr", PARIS),
    ).toEqual({ kind: "today" })
    // 23:30 UTC on the 11th is already the 12th in Paris.
    expect(
      dayLabel(new Date("2026-12-11T23:30:00.000Z"), false, NOW, "fr", PARIS),
    ).toEqual({ kind: "tomorrow" })
    expect(
      dayLabel(new Date("2026-12-10T08:00:00.000Z"), false, NOW, "en", PARIS),
    ).toEqual({ kind: "yesterday" })
  })

  it("formats other days as a short weekday and day number", () => {
    expect(
      dayLabel(new Date("2026-12-14T08:00:00.000Z"), false, NOW, "en", PARIS),
    ).toEqual({ kind: "date", text: "Mon 14" })
    expect(
      dayLabel(new Date("2026-12-14T08:00:00.000Z"), false, NOW, "fr", PARIS),
    ).toEqual({ kind: "date", text: "Lun. 14" })
  })

  it("adds month and year outside the current year", () => {
    expect(
      dayLabel(new Date("2027-01-04T08:00:00.000Z"), false, NOW, "en", PARIS),
    ).toEqual({ kind: "date", text: "Mon 4 Jan 2027" })
  })

  it("reads a date-only event as its floating civil day", () => {
    // UTC midnight of the 12th: in a zone behind UTC it would read as the 11th.
    expect(
      dayLabel(
        new Date("2026-12-12T00:00:00.000Z"),
        true,
        NOW,
        "en",
        "America/New_York",
      ),
    ).toEqual({ kind: "tomorrow" })
    expect(
      dayLabel(
        new Date("2026-12-15T00:00:00.000Z"),
        true,
        NOW,
        "en",
        "America/New_York",
      ),
    ).toEqual({ kind: "date", text: "Tue 15" })
  })
})

it("writes the first of a month with its rank, in French only", () => {
  const label = (day: string, locale: "fr" | "en") =>
    dayLabel(new Date(`${day}T08:00:00.000Z`), false, NOW, locale, PARIS)
  expect(label("2026-10-01", "fr")).toEqual({ kind: "date", text: "Jeu. 1er" })
  expect(label("2027-01-01", "fr")).toEqual({
    kind: "date",
    text: "Ven. 1er janv. 2027",
  })
  expect(label("2026-10-01", "en")).toEqual({ kind: "date", text: "Thu 1" })
})
