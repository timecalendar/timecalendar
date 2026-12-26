import Foundation

/// What the iPhone sends: the classes of 14 days, with every rule of the app applied.
/// The format is described in `mobile/watch/contract/README.md`.
public struct WatchDocument: Equatable, Sendable {
  public static let supportedVersion = 1

  public enum State: String, Decodable, Sendable {
    case ready
    /// The iPhone has no calendar, or its data was erased.
    case empty
  }

  /// A higher one is newer. Milliseconds do not fit in the `Int` of a 32-bit watch.
  public let revision: Int64
  public let language: Language
  public let timeZone: TimeZone
  public let state: State
  /// The first instant that is not covered.
  public let through: Date
  /// When the timetable of the school was last read. Null with personal events only.
  public let refreshedAt: Date?
  public let events: [WatchEvent]
  public let allDay: [AllDayEvent]
}

/// An event with hours, shorter than 24 hours.
public struct WatchEvent: Equatable, Identifiable, Sendable {
  public let uid: String
  public let title: String?
  public let location: String?
  public let startsAt: Date
  public let endsAt: Date
  /// `#RRGGBB`
  public let color: String
  public let isExam: Bool
  public let teachers: [String]
  public let tasksLeft: Int

  public var id: String { uid }
}

/// An event without hours, or one of 24 hours or more.
public struct AllDayEvent: Equatable, Identifiable, Sendable {
  public let uid: String
  public let title: String?
  public let location: String?
  public let firstDay: Day
  public let dayAfterLast: Day
  public let color: String
  public let isExam: Bool
  public let teachers: [String]
  public let tasksLeft: Int

  public var id: String { uid }
  public var lastDay: Day { dayAfterLast.adding(-1) }
}

public enum Language: Sendable {
  case french, english

  /// French for any `fr`, English for the rest, as in the iPhone app.
  public init(locale: String) {
    self = locale.hasPrefix("fr") ? .french : .english
  }
}

// MARK: - Reading

/// What a file or a message contains.
public enum Reading: Equatable, Sendable {
  case document(WatchDocument)
  /// Made for a newer watch app.
  case newerVersion
  case unreadable

  public init(_ data: Data) {
    let decoder = JSONDecoder()
    decoder.dateDecodingStrategy = .custom(Self.instant)
    // The version comes first: a newer document may have another shape.
    guard let version = try? decoder.decode(Version.self, from: data).version else {
      self = .unreadable
      return
    }
    guard version <= WatchDocument.supportedVersion else {
      self = .newerVersion
      return
    }
    guard version == WatchDocument.supportedVersion,
      let document = try? decoder.decode(WatchDocument.self, from: data)
    else {
      self = .unreadable
      return
    }
    self = .document(document)
  }

  private struct Version: Decodable { let version: Int }

  /// "2026-12-14T08:00:00+01:00", or what `toISOString` writes in TypeScript.
  @Sendable private static func instant(from decoder: Decoder) throws -> Date {
    let container = try decoder.singleValueContainer()
    let text = try container.decode(String.self)
    guard let date = Date(strictly: text) else {
      throw DecodingError.dataCorruptedError(in: container, debugDescription: "Not an instant")
    }
    return date
  }
}

extension Date {
  /// `ISO8601DateFormatter` reads "2026-11-31" as 1 December, and ignores what follows a date.
  init?(strictly text: String) {
    guard let parts = text.wholeMatch(of: Self.format), let day = Day(String(parts.day)),
      let hours = Double(parts.hours), let minutes = Double(parts.minutes),
      let seconds = Double(parts.seconds)
    else { return nil }
    let sinceMidnight = hours * 3600 + minutes * 60 + seconds
    // "Z" has no offset.
    let offsetHours = parts.offsetHours.flatMap { Double($0) } ?? 0
    let offsetMinutes = parts.offsetMinutes.flatMap { Double($0) } ?? 0
    let offset = (offsetHours * 3600 + offsetMinutes * 60) * (parts.sign == "-" ? -1 : 1)
    self = day.startInGreenwich + sinceMidnight - offset
  }

  private static let format =
    #/
    (?<day> [-\d]{10} ) T
    (?<hours> [01]\d | 2[0-3] ) : (?<minutes> [0-5]\d ) : (?<seconds> [0-5]\d (?: \.\d{3} )? )
    (?: Z | (?<sign> [-+] ) (?<offsetHours> [01]\d | 2[0-3] ) : (?<offsetMinutes> [0-5]\d ) )
    /#.asciiOnlyDigits()
}

extension WatchDocument: Decodable {
  private enum Key: String, CodingKey {
    case revision, locale, timeZone, state, through, refreshedAt, events, allDay
  }

  public init(from decoder: Decoder) throws {
    let values = try decoder.container(keyedBy: Key.self)
    revision = try values.decode(Int64.self, forKey: .revision)
    language = Language(locale: try values.decode(String.self, forKey: .locale))
    // Hours in a guessed zone would be wrong hours.
    guard let zone = TimeZone(identifier: try values.decode(String.self, forKey: .timeZone))
    else {
      throw DecodingError.dataCorruptedError(
        forKey: .timeZone, in: values, debugDescription: "Unknown time zone")
    }
    timeZone = zone
    state = try values.decode(State.self, forKey: .state)
    let through = try values.decode(Date.self, forKey: .through)
    self.through = through
    // Here and in the events, null is an answer and missing is a mistake. `decode` with an
    // optional type sees the difference, and the reader that Swift writes does not.
    refreshedAt = try values.decode(Date?.self, forKey: .refreshedAt)
    // One bad line of a school must not freeze the watch: only this event is left out.
    events = try values.decode([WatchEvent].self, forKey: .events).filter {
      $0.startsAt < $0.endsAt && $0.endsAt < $0.startsAt + 24 * 60 * 60 && $0.startsAt < through
    }
    allDay = try values.decode([AllDayEvent].self, forKey: .allDay).filter {
      $0.firstDay < $0.dayAfterLast && $0.firstDay.start(in: zone) < through
    }
  }
}

extension WatchEvent: Decodable {
  private enum Key: String, CodingKey {
    case uid, title, location, startsAt, endsAt, color, isExam, teachers, tasksLeft
  }

  public init(from decoder: Decoder) throws {
    let values = try decoder.container(keyedBy: Key.self)
    uid = try values.decode(String.self, forKey: .uid)
    title = try values.decode(String?.self, forKey: .title)
    location = try values.decode(String?.self, forKey: .location)
    startsAt = try values.decode(Date.self, forKey: .startsAt)
    endsAt = try values.decode(Date.self, forKey: .endsAt)
    color = try values.decode(String.self, forKey: .color)
    isExam = try values.decode(Bool.self, forKey: .isExam)
    teachers = try values.decode([String].self, forKey: .teachers)
    tasksLeft = try values.decode(Int.self, forKey: .tasksLeft)
  }
}

extension AllDayEvent: Decodable {
  private enum Key: String, CodingKey {
    case uid, title, location, firstDay, dayAfterLast, color, isExam, teachers, tasksLeft
  }

  public init(from decoder: Decoder) throws {
    let values = try decoder.container(keyedBy: Key.self)
    uid = try values.decode(String.self, forKey: .uid)
    title = try values.decode(String?.self, forKey: .title)
    location = try values.decode(String?.self, forKey: .location)
    firstDay = try values.decode(Day.self, forKey: .firstDay)
    dayAfterLast = try values.decode(Day.self, forKey: .dayAfterLast)
    color = try values.decode(String.self, forKey: .color)
    isExam = try values.decode(Bool.self, forKey: .isExam)
    teachers = try values.decode([String].self, forKey: .teachers)
    tasksLeft = try values.decode(Int.self, forKey: .tasksLeft)
  }
}

// MARK: - Order

/// What to do with a message from the iPhone. Only `keep` replaces the stored document.
public enum Arrival: Equatable, Sendable {
  case keep(WatchDocument)
  /// The stored one stays: this one is late, or was sent twice.
  case notNewer
  /// Keep the stored document, and say to update the watch app.
  case needsUpdate
  case unreadable

  public init(_ data: Data, stored: WatchDocument?, at now: Date) {
    switch Reading(data) {
    case .newerVersion: self = .needsUpdate
    case .unreadable: self = .unreadable
    case .document(let received):
      let isKept = stored.map { received.replaces($0, at: now) } ?? true
      self = isKept ? .keep(received) : .notNewer
    }
  }
}

extension WatchDocument {
  /// The higher revision wins. But a revision is a clock: one of the future, left by an iPhone
  /// whose date was wrong, would refuse every document until then. It gives way to one of today.
  func replaces(_ stored: WatchDocument, at now: Date) -> Bool {
    let tomorrow = Int64((now.timeIntervalSince1970 + 24 * 60 * 60) * 1000)
    if stored.revision > tomorrow && revision <= tomorrow { return true }
    return revision > stored.revision
  }
}
