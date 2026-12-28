import Foundation

/// What the watch face shows at one instant. The rules are the ones of P01 in
/// `docs/projects/apple-watch/product.md`.
public struct Face: Equatable, Sendable {
  public enum Content: Equatable, Sendable {
    /// Began less than 10 minutes ago, for a student who arrives late.
    case justStarted(Choice)
    /// The next one of today, even during another one.
    case nextToday(Choice)
    /// Nothing else begins today. The face shows the hour it ends.
    case inProgress(Choice)
    /// The first one of the next day that has one.
    case nextDay(Choice, DayDistance)
    case nothingAhead(Ending)

    var choice: Choice? {
      switch self {
      case .justStarted(let choice), .nextToday(let choice), .inProgress(let choice),
        .nextDay(let choice, _):
        choice
      case .nothingAhead: nil
      }
    }
  }

  public let content: Content
  /// The small sign beside the hour: no news from the school for three days.
  public let isOld: Bool
  /// The same sign: until the day of this class, an event has hours that could not be read. It
  /// could be the next one.
  public let hasHoursToCheck: Bool

  /// `document` is null when the watch has received nothing.
  public init(at now: Date, _ document: WatchDocument?) {
    content = Self.content(at: now, document)
    isOld = document?.isOld(at: now) ?? false
    hasHoursToCheck =
      if let document, let event = content.choice?.event,
        let toCheck = document.notCertain(from: document.day(of: now)).first
      {
        toCheck <= max(document.day(of: now), document.day(of: event.startsAt))
      } else {
        false
      }
  }

  private static func content(at now: Date, _ document: WatchDocument?) -> Content {
    guard let document, document.state == .ready else {
      return .nothingAhead(Ending(at: now, document))
    }
    let today = document.day(of: now)
    let inProgress = document.events.filter { $0.isInProgress(at: now) }
    let ahead = document.events.filter { $0.begins > now }

    let justStarted = inProgress.filter { now < $0.stopsBeingNew }
    if let choice = Choice(lastToBeginOf: justStarted) { return .justStarted(choice) }

    let laterToday = ahead.filter { document.day(of: $0.startsAt) == today }
    if let choice = Choice(firstToBeginOf: laterToday) { return .nextToday(choice) }

    if let choice = Choice(lastToBeginOf: inProgress) { return .inProgress(choice) }

    if let choice = Choice(firstToBeginOf: ahead) {
      let day = document.day(of: choice.event.startsAt)
      return .nextDay(choice, DayDistance(from: today, to: day))
    }
    return .nothingAhead(Ending(at: now, document))
  }
}

/// One event among those that begin at the same minute.
public struct Choice: Equatable, Sendable {
  public let event: WatchEvent
  /// How many others begin with it.
  public let others: Int

  init?(firstToBeginOf events: [WatchEvent]) {
    self.init(events, beginningAt: events.map(\.begins).min())
  }

  init?(lastToBeginOf events: [WatchEvent]) {
    self.init(events, beginningAt: events.map(\.begins).max())
  }

  private init?(_ events: [WatchEvent], beginningAt minute: Date?) {
    let together = events.filter { $0.begins == minute }
    guard let event = together.min(by: WatchEvent.isChosenBefore) else { return nil }
    self.event = event
    others = together.count - 1
  }
}

/// What to say when no event is left.
public enum Ending: Equatable, Sendable {
  /// This day is covered and certain, and every day before it.
  case noClass(through: Day)
  case openPhone(Reason)

  public enum Reason: Equatable, Sendable {
    case nothingReceived, noCalendar, dataEnded
    /// The hours of an event of today are wrong in the data.
    case notCertain
  }

  init(at now: Date, _ document: WatchDocument?) {
    guard let document else {
      self = .openPhone(.nothingReceived)
      return
    }
    guard document.state == .ready else {
      self = .openPhone(.noCalendar)
      return
    }
    let today = document.day(of: now)
    // A day that the document covers only in part is not covered.
    let end = document.day(of: document.through)
    let notCertain = document.notCertain(from: today).first
    if today >= end {
      self = .openPhone(.dataEnded)
    } else if today == notCertain {
      self = .openPhone(.notCertain)
    } else {
      self = .noClass(through: min(end, notCertain ?? end).adding(-1))
    }
  }
}

extension WatchEvent {
  /// The minute on the face. Every rule counts from it: with their seconds, two events that
  /// begin together would take turns on the face.
  var begins: Date {
    Date(timeIntervalSince1970: (startsAt.timeIntervalSince1970 / 60).rounded(.down) * 60)
  }

  var stopsBeingNew: Date { begins + 10 * 60 }

  /// The end keeps its seconds. An event that ends when it begins is over at the minute it begins.
  var ends: Date { endsAt == startsAt ? begins : endsAt }

  /// At the instant it ends, it is over.
  func isInProgress(at now: Date) -> Bool { begins <= now && now < ends }

  /// Among events that begin together: an exam, then the one that ends first. The identifier
  /// decides last, so that the face never hesitates.
  static func isChosenBefore(_ one: WatchEvent, _ other: WatchEvent) -> Bool {
    if one.isExam != other.isExam { return one.isExam }
    if one.ends != other.ends { return one.ends < other.ends }
    return one.uid < other.uid
  }
}

extension WatchDocument {
  /// The day of this instant, in the zone of the document.
  public func day(of instant: Date) -> Day { Day(instant, in: timeZone) }

  /// When the data becomes old: 72 hours without news from the school.
  var becomesOldAt: Date? { refreshedAt.map { $0 + 72 * 60 * 60 } }

  public func isOld(at now: Date) -> Bool {
    guard let becomesOldAt else { return false }
    return now >= becomesOldAt
  }
}
