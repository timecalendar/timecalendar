import Foundation

/// One line of the list, in the order of the screen. The first screen of the smallest watch must
/// hold the next class, so what comes before it is as short as it can be.
public struct AgendaLine: Equatable, Identifiable, Sendable {
  public enum Content: Equatable, Sendable {
    /// The name of a day, above its lines. Today has none: it takes the place of a class.
    case day
    case inProgress(WatchEvent)
    /// The next class, and how many others begin with it. They are the lines after it.
    case next(WatchEvent, others: Int)
    case later(WatchEvent)
    case free(from: Date, to: Date)
    case notCertain
    /// Under the name of its day.
    case allDay(AllDayEvent)
    /// What the days before the next class have, in one line. An exam is first, and the distance
    /// is the one of the first event.
    case allDayBeforeNext([AllDayEvent], DayDistance)
  }

  public let day: Day
  public let distance: DayDistance
  public let content: Content

  public var id: String {
    switch content {
    case .day: "day \(day.number)"
    case .inProgress(let event), .next(let event, _), .later(let event): "event \(event.uid)"
    case .free(let from, _): "free \(from.timeIntervalSince1970)"
    case .notCertain: "not certain \(day.number)"
    case .allDay(let event): "all day \(event.uid)"
    case .allDayBeforeNext: "all day before next"
    }
  }
}

extension Agenda {
  public var lines: [AgendaLine] {
    let next = days.lazy.compactMap(\.firstToBegin).first
    let nextDay = next.flatMap { next in days.first { $0.firstToBegin == next } }
    let before = days.filter { day in nextDay.map { day.day < $0.day } ?? false }

    let gathered = before.flatMap { day in day.allDay.map { (event: $0, distance: day.distance) } }
    let first = gathered.first { $0.event.isExam } ?? gathered.first
    let gatheredLine = first.map { first in
      let others = gathered.map(\.event).filter { $0 != first.event }
      return AgendaLine.Content.allDayBeforeNext([first.event] + others, first.distance)
    }
    // A class in progress is enough above the next one.
    let isGatheredFirst = before.allSatisfy(\.rows.isEmpty)

    var lines: [AgendaLine] = []
    if isGatheredFirst, let day = before.first, let gatheredLine {
      lines.append(AgendaLine(day: day.day, distance: day.distance, content: gatheredLine))
    }
    for day in days {
      let isBeforeNext = before.contains(day)
      var contents = day.rows.map { $0.content(next: next, in: day) }
      if !isBeforeNext { contents += day.allDay.map { .allDay($0) } }
      guard !contents.isEmpty else { continue }
      if day == nextDay, !isGatheredFirst, let gatheredLine { contents.append(gatheredLine) }
      if day.distance != .today { contents.insert(.day, at: 0) }
      lines += contents.map { AgendaLine(day: day.day, distance: day.distance, content: $0) }
    }
    return lines
  }

  /// The same lines, with one part for each day. A part begins with the name of its day, if it has one.
  public var parts: [[AgendaLine]] {
    lines.reduce(into: []) { parts, line in
      if parts.isEmpty || line.content == .day { parts.append([]) }
      parts[parts.count - 1].append(line)
    }
  }

  /// The events that are in one line before the next class.
  public var allDayBeforeNext: [AllDayEvent] {
    lines.lazy.compactMap { line in
      if case .allDayBeforeNext(let events, _) = line.content { events } else { nil }
    }.first ?? []
  }

  /// What the end of the list says, or null when its last line already says it.
  public func closing(_ words: WatchWords) -> String? {
    guard let last = days.last else { return words.ending(ending) }
    if last.rows.last == .notCertain { return nil }
    let isAllCertain = !days.contains { $0.rows.contains(.notCertain) }
    if case .noClass(let through) = ending, isAllCertain, through >= last.day {
      return words.nothingElse(through: through)
    }
    return words.openPhone
  }
}

extension AgendaDay {
  fileprivate var firstToBegin: WatchEvent? {
    rows.lazy.compactMap { row in
      if case .event(let event, isInProgress: false) = row { event } else { nil }
    }.first
  }
}

extension AgendaRow {
  fileprivate func content(next: WatchEvent?, in day: AgendaDay) -> AgendaLine.Content {
    switch self {
    case .event(let event, isInProgress: true):
      return .inProgress(event)
    case .event(let event, isInProgress: false):
      guard event == next else { return .later(event) }
      let together = day.rows.filter { row in
        if case .event(let other, isInProgress: false) = row { other.begins == event.begins } else {
          false
        }
      }
      return .next(event, others: together.count - 1)
    case .free(let from, let to):
      return .free(from: from, to: to)
    case .notCertain:
      return .notCertain
    }
  }
}
