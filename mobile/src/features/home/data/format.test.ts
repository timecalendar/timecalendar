import {
  formatEventStartDay,
  formatHomeDate,
  formatHomeDayParts,
  formatUpdatedAt,
} from "./format"

const PARIS = "Europe/Paris"
// Friday 11 December 2026, 09:42 in Paris.
const friday = new Date("2026-12-11T08:42:00.000Z")

describe("home day labels", () => {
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

  it("splits a day into the time column's two lines", () => {
    const monday = new Date("2026-12-14T07:00:00.000Z")
    expect(formatHomeDayParts(monday, "en", PARIS)).toEqual({
      weekday: "Mon",
      date: "14 Dec",
    })
    expect(formatHomeDayParts(monday, "fr", PARIS)).toEqual({
      weekday: "lun.",
      date: "14 déc.",
    })
  })

  it("keeps an all-day event on its floating UTC day", () => {
    const allDay = {
      allDay: true,
      startsAt: new Date(Date.UTC(2026, 11, 15)),
    }
    // Tahiti (UTC−10) would read the 14th off the instant.
    expect(formatEventStartDay(allDay, "en", "Pacific/Tahiti")).toBe(
      "Tue 15 Dec",
    )
    expect(
      formatEventStartDay(
        { allDay: false, startsAt: new Date("2026-12-15T08:00:00.000Z") },
        "en",
        PARIS,
      ),
    ).toBe("Tue 15 Dec")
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
})
