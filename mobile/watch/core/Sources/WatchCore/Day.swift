import Foundation

/// A Gregorian day, without an hour and without a zone.
///
/// Days are counted, never made by adding 24 hours: a day of 23 or 25 hours is one day.
public struct Day: Hashable, Comparable, Sendable {
  /// Days since 1 January 1970.
  let number: Int

  init(number: Int) { self.number = number }

  /// The day that a clock of this zone shows at this instant.
  public init(_ instant: Date, in zone: TimeZone) {
    let localSeconds = instant.timeIntervalSince1970 + Double(zone.secondsFromGMT(for: instant))
    number = Int((localSeconds / Self.seconds).rounded(.down))
  }

  /// "2026-12-14"
  public init?(_ text: String) {
    guard let parts = text.wholeMatch(of: Self.format),
      let year = Int(parts.1), let month = Int(parts.2), let day = Int(parts.3),
      let date = Self.gregorian.date(from: DateComponents(year: year, month: month, day: day))
    else { return nil }
    self.init(date, in: Self.gregorian.timeZone)
    // "2026-02-30" is not 2 March.
    guard self.month == month, self.dayOfMonth == day else { return nil }
  }

  public func adding(_ days: Int) -> Day { Day(number: number + days) }

  /// 0 for the same day, 1 for the next one.
  public func days(until other: Day) -> Int { other.number - number }

  public static func < (one: Day, other: Day) -> Bool { one.number < other.number }

  /// The first instant of the day. In some zones, it is not midnight on the day the clocks change.
  public func start(in zone: TimeZone) -> Date {
    let noonInGreenwich = Date(timeIntervalSince1970: (Double(number) + 0.5) * Self.seconds)
    let noon = noonInGreenwich - Double(zone.secondsFromGMT(for: noonInGreenwich))
    var calendar = Calendar(identifier: .gregorian)
    calendar.timeZone = zone
    return calendar.startOfDay(for: noon)
  }

  /// Midnight in Greenwich.
  var startInGreenwich: Date { Date(timeIntervalSince1970: Double(number) * Self.seconds) }

  /// 0 is Sunday. 1 January 1970 was a Thursday.
  var weekday: Int { ((number + 4) % 7 + 7) % 7 }
  var month: Int { Self.gregorian.component(.month, from: startInGreenwich) }
  var dayOfMonth: Int { Self.gregorian.component(.day, from: startInGreenwich) }

  private static let seconds = 86_400.0
  private static let format = #/(\d{4})-(\d\d)-(\d\d)/#.asciiOnlyDigits()
  private static let gregorian: Calendar = {
    var calendar = Calendar(identifier: .gregorian)
    calendar.timeZone = TimeZone(secondsFromGMT: 0)!
    return calendar
  }()
}

extension Day: Decodable {
  public init(from decoder: Decoder) throws {
    let container = try decoder.singleValueContainer()
    guard let day = Day(try container.decode(String.self)) else {
      throw DecodingError.dataCorruptedError(in: container, debugDescription: "Not a day")
    }
    self = day
  }
}

/// How a day is named, seen from another one.
public enum DayDistance: Equatable, Sendable {
  case today, tomorrow
  /// The name of the day is enough.
  case thisWeek
  /// Seven days or more: the name alone could be the one of this week.
  case later

  init(from today: Day, to day: Day) {
    switch today.days(until: day) {
    case ...0: self = .today
    case 1: self = .tomorrow
    case 2...6: self = .thisWeek
    default: self = .later
    }
  }
}
