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
public struct WatchEvent: Decodable, Equatable, Identifiable, Sendable {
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
public struct AllDayEvent: Decodable, Equatable, Identifiable, Sendable {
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
    guard let document = try? decoder.decode(WatchDocument.self, from: data) else {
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
    guard let date = seconds.date(from: text) ?? milliseconds.date(from: text) else {
      throw DecodingError.dataCorruptedError(in: container, debugDescription: "Not an instant")
    }
    return date
  }

  // One of each: a document has up to two thousand instants.
  private static let seconds = ISO8601DateFormatter()
  private static let milliseconds = {
    let formatter = ISO8601DateFormatter()
    formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
    return formatter
  }()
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
    through = try values.decode(Date.self, forKey: .through)
    // Null is an answer. Missing is a mistake, and would make old data look fresh.
    refreshedAt = try values.decode(Date?.self, forKey: .refreshedAt)
    events = try values.decode([WatchEvent].self, forKey: .events)
    allDay = try values.decode([AllDayEvent].self, forKey: .allDay)
  }
}

// MARK: - Order

/// What to do with a message from the iPhone. Only `keep` replaces the stored document.
public enum Arrival: Equatable, Sendable {
  case keep(WatchDocument)
  /// Not newer than the stored one: late, or sent twice.
  case notNewer
  /// Keep the stored document, and say to update the watch app.
  case needsUpdate
  case unreadable

  public init(_ data: Data, stored: WatchDocument?) {
    switch Reading(data) {
    case .newerVersion: self = .needsUpdate
    case .unreadable: self = .unreadable
    case .document(let received):
      if let stored, received.revision <= stored.revision {
        self = .notNewer
      } else {
        self = .keep(received)
      }
    }
  }
}
