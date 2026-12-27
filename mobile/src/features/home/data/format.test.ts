import {
  formatFocusDuration,
  formatGapDuration,
  formatHomeDate,
  formatHomeDayHeading,
  formatHomeDayParts,
  formatHomeFullDate,
  formatHomeNearDay,
  formatHomeShortDay,
  formatUpdatedAt,
} from "./format"

const PARIS = "Europe/Paris"
// Friday 11 December 2026, 09:42 in Paris.
const friday = new Date("2026-12-11T08:42:00.000Z")

describe("home day labels", () => {
  it("names a day of the coming week alone, and dates the ones after", () => {
    const day = (iso: string) =>
      formatHomeNearDay(new Date(iso), friday, "fr", PARIS)
    expect(day("2026-12-14T08:00:00.000Z")).toBe("Lundi")
    expect(day("2026-12-17T08:00:00.000Z")).toBe("Jeudi")
    expect(day("2026-12-18T08:00:00.000Z")).toBe("Vendredi 18 déc.")
  })

  it("titles Home with the short weekday, day and month", () => {
    expect(formatHomeDate(friday, "en", PARIS)).toBe("Fri 11 Dec")
    expect(formatHomeDate(friday, "fr", PARIS)).toBe("ven. 11 déc.")
  })

  it("reads the day on the display zone's calendar", () => {
    // 23:30Z on the 10th is already the 11th in Nouméa (UTC+11).
    const lateUtc = new Date("2026-12-10T23:30:00.000Z")
    expect(formatHomeDate(lateUtc, "en", "Pacific/Noumea")).toBe("Fri 11 Dec")
    expect(formatHomeDate(lateUtc, "en", "Pacific/Tahiti")).toBe("Thu 10 Dec")
  })

  it("splits a day into a day badge's two lines", () => {
    const monday = new Date("2026-12-14T07:00:00.000Z")
    expect(formatHomeDayParts(monday, "en", PARIS)).toEqual({
      weekday: "Mon",
      dayOfMonth: "14",
    })
    expect(formatHomeDayParts(monday, "fr", PARIS)).toEqual({
      weekday: "lun.",
      dayOfMonth: "14",
    })
  })

  it("names the update time today and the date before", () => {
    const time = () => "09:12"
    expect(
      formatUpdatedAt(
        new Date("2026-12-11T08:12:00.000Z"),
        friday,
        "en",
        PARIS,
        time,
      ),
    ).toEqual({ sameDay: true, text: "09:12" })
    expect(
      formatUpdatedAt(
        new Date("2026-12-10T08:12:00.000Z"),
        friday,
        "fr",
        PARIS,
        time,
      ),
    ).toEqual({ sameDay: false, text: "10 déc." })
  })

  it("heads a listed day with its full weekday and date", () => {
    const monday = new Date("2026-12-14T07:00:00.000Z")
    expect(formatHomeDayHeading(monday, "en", PARIS)).toBe("Monday 14 Dec")
    expect(formatHomeDayHeading(monday, "fr", PARIS)).toBe("Lundi 14 déc.")
  })

  it("writes a free gap in hours and two-digit minutes", () => {
    expect(formatGapDuration(60)).toBe("1 h")
    expect(formatGapDuration(105)).toBe("1 h 45")
    expect(formatGapDuration(65)).toBe("1 h 05")
    expect(formatGapDuration(120)).toBe("2 h")
  })

  it("writes a countdown in minutes below an hour", () => {
    expect(formatFocusDuration(19)).toBe("19 min")
    expect(formatFocusDuration(60)).toBe("1 h")
    expect(formatFocusDuration(65)).toBe("1 h 05")
  })
})

it("writes the first of a month with its rank, in French only", () => {
  const first = new Date("2027-01-01T08:00:00.000Z")
  expect(formatHomeDate(first, "fr", PARIS)).toBe("ven. 1er janv.")
  expect(formatHomeFullDate(first, "fr", PARIS)).toBe("Vendredi 1er janvier")
  expect(formatHomeDayHeading(first, "fr", PARIS)).toBe("Vendredi 1er janv.")
  expect(formatHomeShortDay(first, "fr", PARIS)).toBe("1er janv.")
  expect(formatHomeShortDay(first, "en", PARIS)).toBe("1 Jan")
  expect(formatUpdatedAt(first, friday, "fr", PARIS, String).text).toBe(
    "1er janv.",
  )
  expect(formatHomeDate(first, "en", PARIS)).toBe("Fri 1 Jan")
  // The badge has a number alone.
  expect(formatHomeDayParts(first, "fr", PARIS).dayOfMonth).toBe("1")
})
