import Foundation
import Testing

@testable import WatchCore

@Suite struct DayTests {
  @Test func readsADay() {
    #expect(Day("1970-01-01")?.number == 0)
    #expect(Day("2026-12-14")!.days(until: Day("2027-01-01")!) == 18)
    #expect(Day("2028-02-29") != nil)
    for text in [
      "", "2026-12", "2027-02-29", "2026-02-30", "2026-13-01", "14/12/2026",
      "2026-1-01", "+026-01-01", "2026-01-01 ",
    ] {
      #expect(Day(text) == nil, "\(text)")
    }
  }

  /// Santiago skips midnight when its clocks go forward, Lord Howe moves by 30 minutes, and
  /// Kiritimati is 14 hours ahead.
  @Test(arguments: [
    "Europe/Paris", "America/Montreal", "America/Santiago", "Australia/Lord_Howe",
    "Pacific/Kiritimati", "Asia/Kolkata", "Pacific/Pago_Pago",
  ])
  func aDayBeginsOnceInEveryZone(_ identifier: String) {
    let zone = TimeZone(identifier: identifier)!
    let first = Day("2026-01-01")!
    for number in 0..<730 {
      let day = first.adding(number)
      let start = day.start(in: zone)
      #expect(Day(start, in: zone) == day)
      #expect(Day(start - 1, in: zone) == day.adding(-1))
    }
  }

  @Test func theDaysOfTheChangeHaveTheirOwnLength() {
    let paris = TimeZone(identifier: "Europe/Paris")!
    func hours(_ text: String) -> Double {
      let day = Day(text)!
      return day.adding(1).start(in: paris).timeIntervalSince(day.start(in: paris)) / 3600
    }
    #expect(hours("2027-03-28") == 23)
    #expect(hours("2027-10-31") == 25)
    #expect(hours("2027-10-30") == 24)
  }
}
