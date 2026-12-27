import Foundation

/// The list of the app: now, the rest of today, then the days after.
public struct Agenda: Equatable, Sendable {
  /// The days that have something, in order. Today is one of them only while it has something left.
  public let days: [AgendaDay]
  /// What to say when there is no day, and until when the data is certain when there are some.
  public let ending: Ending
  public let isOld: Bool

  /// `document` is null when the watch has received nothing.
  public init(at now: Date, _ document: WatchDocument?) {
    ending = Ending(at: now, document)
    guard let document, document.state == .ready else {
      days = []
      isOld = false
      return
    }
    isOld = document.isOld(at: now)

    let today = document.day(of: now)
    // An event that began yesterday and is not over belongs to today.
    let events = Dictionary(
      grouping: document.events.filter { $0.ends > now },
      by: { max(document.day(of: $0.startsAt), today) })
    // A holiday of ten days is one line, on its first day that is not over.
    let allDay = Dictionary(
      grouping: document.allDay.filter { $0.lastDay >= today },
      by: { max($0.firstDay, today) })

    // Listed even with nothing in them: a day that is missing here looks free.
    let notCertain = document.notCertain(from: today)

    // An event that goes on after midnight keeps the student busy on the next day.
    var busyUntil = Date.distantPast
    days = Set(events.keys).union(allDay.keys).union(notCertain).sorted().map { day in
      let eventsOfDay = events[day, default: []]
      defer { busyUntil = eventsOfDay.map(\.ends).reduce(busyUntil, max) }
      return AgendaDay(
        day: day,
        distance: DayDistance(from: today, to: day),
        allDay: allDay[day, default: []],
        rows: AgendaRow.list(
          eventsOfDay, at: now, busyUntil: busyUntil, isCertain: !notCertain.contains(day)))
    }
  }
}

extension Agenda {
  /// The instant of a screen that SwiftUI draws again each minute. It first asks for the beginning
  /// of the minute, when a class that is over since was still in progress. It asks for the dimmed
  /// screens before their time.
  public static func instant(asked: Date, now: Date = Date()) -> Date { max(asked, now) }
}

public struct AgendaDay: Equatable, Identifiable, Sendable {
  public let day: Day
  public let distance: DayDistance
  public let allDay: [AllDayEvent]
  public let rows: [AgendaRow]

  public var id: Day { day }
}

public enum AgendaRow: Equatable, Identifiable, Sendable {
  case event(WatchEvent, isInProgress: Bool)
  /// An hour or more with nothing, between two events of the same day.
  case free(from: Date, to: Date)
  /// An event of this day was left out: say to open the app of the iPhone. It is the last line.
  case notCertain

  public var id: String {
    switch self {
    case .event(let event, _): "event \(event.uid)"
    case .free(let from, _): "free \(from.timeIntervalSince1970)"
    case .notCertain: "not certain"
    }
  }

  static let shortestFreePeriod: TimeInterval = 60 * 60

  /// A free period that has already begun is not listed, as on the Home screen of the iPhone.
  /// The hours before the first event of the day are not one either.
  static func list(
    _ events: [WatchEvent], at now: Date, busyUntil: Date, isCertain: Bool
  ) -> [AgendaRow] {
    let inOrder = events.sorted {
      $0.begins == $1.begins ? WatchEvent.isChosenBefore($0, $1) : $0.begins < $1.begins
    }
    var rows: [AgendaRow] = []
    var busyUntil = busyUntil
    for event in inOrder {
      if isCertain, !rows.isEmpty,
        event.begins.timeIntervalSince(busyUntil) >= shortestFreePeriod
      {
        rows.append(.free(from: busyUntil, to: event.begins))
      }
      rows.append(.event(event, isInProgress: event.isInProgress(at: now)))
      // A short class inside a long one does not free the student.
      busyUntil = max(busyUntil, event.ends)
    }
    return isCertain ? rows : rows + [.notCertain]
  }
}
