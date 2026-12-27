import Foundation

/// One line of the list, in the order of the screen. The first screen of the smallest watch must
/// hold the next class, so what comes before it is as short as it can be.
public struct AgendaLine: Equatable, Identifiable, Sendable {
  public enum Content: Equatable, Sendable {
    /// The name of a day, above its lines. Today has none: it takes the place of a class.
    case day
    case inProgress(WatchEvent)
    /// The next class, and how many others begin with it. They are among the lines after it.
    /// `hasDay`: its card names its day, in the place of a line above it.
    case next(WatchEvent, others: Int, hasDay: Bool)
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
    case .inProgress(let event), .next(let event, _, _), .later(let event): "event \(event.uid)"
    case .free(let from, _): "free \(from.timeIntervalSince1970)"
    case .notCertain: "not certain \(day.number)"
    case .allDay(let event): "all day \(event.uid)"
    case .allDayBeforeNext: "all day before next"
    }
  }
}

extension Agenda {
  /// With the largest text the lines above the next class are fewer, so that its hour, its name and
  /// its room stay on the first screen of the smallest watch.
  public func lines(isLargestText: Bool = false) -> [AgendaLine] {
    let nextDay = nextDay
    let next = nextDay?.firstToBegin
    let before = days.filter { day in nextDay.map { day.day < $0.day } ?? false }

    let gathered = before.flatMap { day in day.allDay.map { (event: $0, distance: day.distance) } }
    let first = gathered.first { $0.event.isExam } ?? gathered.first
    let gatheredLine = first.map { first in
      let others = gathered.map(\.event).filter { $0 != first.event }
      return AgendaLine.Content.allDayBeforeNext([first.event] + others, first.distance)
    }
    let inProgress = days.first?.inProgress ?? []
    // The others come just after the next class, if it is on the same day.
    let above =
      nextDay == days.first ? Array(inProgress.prefix(isLargestText ? 1 : 2)) : inProgress
    // The notice above the list already names this day.
    let named = before.first { $0.day == dayToCheck && $0.rows == [.notCertain] }
    // A class in progress is enough above the next one.
    let isGatheredFirst = before.allSatisfy { $0.rows.isEmpty || $0 == named }

    var lines: [AgendaLine] = []
    if isGatheredFirst, let day = before.first, let gatheredLine {
      lines.append(AgendaLine(day: day.day, distance: day.distance, content: gatheredLine))
    }
    for day in days where day != named {
      let isBeforeNext = before.contains(day)
      var contents: [AgendaLine.Content] = []
      for row in day.rows {
        if case .event(let event, isInProgress: true) = row, !above.contains(event) { continue }
        let content = row.content(next: next, in: day)
        if case .next = content {
          if isLargestText, case .free? = contents.last { contents.removeLast() }
          contents.append(content)
          contents += inProgress.filter { !above.contains($0) }.map { .inProgress($0) }
        } else {
          contents.append(content)
        }
      }
      if !isBeforeNext { contents += day.allDay.map { .allDay($0) } }
      guard !contents.isEmpty else { continue }
      if day == nextDay, !isGatheredFirst, let gatheredLine { contents.append(gatheredLine) }
      if isLargestText, day == nextDay, !lines.isEmpty, day.distance != .today,
        case .next(let event, let others, _)? = contents.first
      {
        contents[0] = .next(event, others: others, hasDay: true)
      } else if day.distance != .today {
        contents.insert(.day, at: 0)
      }
      lines += contents.map { AgendaLine(day: day.day, distance: day.distance, content: $0) }
    }
    return lines
  }

  /// The same lines, with one part for each day. A part begins with the name of its day, if it has one.
  public func parts(isLargestText: Bool = false) -> [[AgendaLine]] {
    lines(isLargestText: isLargestText).reduce(into: []) { parts, line in
      if parts.last?.last?.day != line.day { parts.append([]) }
      parts[parts.count - 1].append(line)
    }
  }

  /// The events that are in one line before the next class.
  public var allDayBeforeNext: [AllDayEvent] {
    lines().lazy.compactMap { line in
      if case .allDayBeforeNext(let events, _) = line.content { events } else { nil }
    }.first ?? []
  }

  /// The first day until the next class that has an event with wrong hours. This event could be
  /// the next one.
  public var dayToCheck: Day? {
    guard let nextDay else { return nil }
    return days.first { $0.day <= nextDay.day && $0.rows.last == .notCertain }?.day
  }

  /// The day of the next class.
  private var nextDay: AgendaDay? { days.first { $0.firstToBegin != nil } }

  /// What the end of the list says, or null when its last line already says it.
  public func closing(_ words: WatchWords) -> String? {
    guard let last = days.last else { return words.ending(ending, isOld: isOld) }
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

  /// The one that began last is first, as on the face.
  fileprivate var inProgress: [WatchEvent] {
    rows.compactMap { row in
      if case .event(let event, isInProgress: true) = row { event } else { nil }
    }.sorted {
      $0.begins == $1.begins ? WatchEvent.isChosenBefore($0, $1) : $0.begins > $1.begins
    }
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
      return .next(event, others: together.count - 1, hasDay: false)
    case .free(let from, let to):
      return .free(from: from, to: to)
    case .notCertain:
      return .notCertain
    }
  }
}
