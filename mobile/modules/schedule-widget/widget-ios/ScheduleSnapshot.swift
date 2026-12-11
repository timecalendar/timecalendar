import Foundation

/// One event of the snapshot the app publishes (src/features/widgets/data/snapshot.ts).
/// Instants are epoch milliseconds.
struct WidgetEvent: Codable, Hashable, Identifiable {
  let uid: String
  let title: String?
  let location: String?
  let startsAt: Double
  let endsAt: Double
  let color: String
  let isExam: Bool
  let pendingTasksCount: Int
  let kind: String
  let path: String

  var id: String { uid }
  var start: Date { Date(timeIntervalSince1970: startsAt / 1000) }
  var end: Date { Date(timeIntervalSince1970: endsAt / 1000) }
}

struct WidgetSnapshot: Codable {
  static let supportedVersion = 1

  let version: Int
  let generatedAt: Double
  let locale: String
  let timeZone: String
  let events: [WidgetEvent]

  var zone: TimeZone { TimeZone(identifier: timeZone) ?? .current }

  var calendar: Calendar {
    var calendar = Calendar(identifier: .gregorian)
    calendar.timeZone = zone
    calendar.locale = Locale(identifier: locale)
    return calendar
  }
}

enum SnapshotStore {
  static let snapshotKey = "timecalendar.widget.snapshot.v1"

  static var appGroup: String? {
    Bundle.main.object(forInfoDictionaryKey: "TCScheduleWidgetAppGroup") as? String
  }

  static var urlScheme: String? {
    Bundle.main.object(forInfoDictionaryKey: "TCScheduleWidgetURLScheme") as? String
  }

  static func load() -> WidgetSnapshot? {
    guard
      let group = appGroup,
      let defaults = UserDefaults(suiteName: group),
      let json = defaults.string(forKey: snapshotKey),
      let data = json.data(using: .utf8),
      let snapshot = try? JSONDecoder().decode(WidgetSnapshot.self, from: data),
      snapshot.version == WidgetSnapshot.supportedVersion
    else { return nil }
    return snapshot
  }

  static func url(for event: WidgetEvent) -> URL? {
    guard let scheme = urlScheme, !scheme.isEmpty else { return nil }
    return URL(string: "\(scheme)://\(event.path)")
  }
}

enum DayRelation {
  case today
  case tomorrow
  case later
}

/// What a widget shows at one instant: the day it is anchored on (today while
/// classes remain, else the next day with classes) and that day's remaining
/// events. Ended events disappear on their own, so the widget rolls from class
/// to class and from today to the next school day without the app running.
struct DaySchedule {
  let day: Date
  let relation: DayRelation
  let events: [WidgetEvent]
  let current: WidgetEvent?
  let next: WidgetEvent?

  /// The event the compact layouts feature: the ongoing one, else the next.
  var focus: WidgetEvent? { current ?? next ?? events.first }

  static func at(_ now: Date, events: [WidgetEvent], calendar: Calendar) -> DaySchedule? {
    let remaining = events
      .filter { $0.end > now }
      .sorted { $0.start == $1.start ? $0.uid < $1.uid : $0.start < $1.start }
    guard let first = remaining.first else { return nil }
    let day = calendar.startOfDay(for: max(first.start, now))
    let dayEvents = remaining.filter {
      calendar.isDate(max($0.start, now), inSameDayAs: day)
    }
    let today = calendar.startOfDay(for: now)
    let relation: DayRelation
    if calendar.isDate(day, inSameDayAs: today) {
      relation = .today
    } else if let tomorrow = calendar.date(byAdding: .day, value: 1, to: today),
      calendar.isDate(day, inSameDayAs: tomorrow)
    {
      relation = .tomorrow
    } else {
      relation = .later
    }
    return DaySchedule(
      day: day,
      relation: relation,
      events: dayEvents,
      current: dayEvents.first { $0.start <= now },
      next: dayEvents.first { $0.start > now }
    )
  }
}

extension WidgetSnapshot {
  /// Shown in the widget gallery before the app has published anything.
  static func preview(now: Date = Date()) -> WidgetSnapshot {
    let base = (now.timeIntervalSince1970 * 1000).rounded()
    let minute = 60_000.0
    func event(_ uid: String, _ title: String, _ room: String, _ start: Double, _ length: Double, _ color: String, exam: Bool = false, tasks: Int = 0) -> WidgetEvent {
      WidgetEvent(
        uid: uid, title: title, location: room,
        startsAt: base + start * minute, endsAt: base + (start + length) * minute,
        color: color, isExam: exam, pendingTasksCount: tasks, kind: "synced",
        path: "event-details/\(uid)"
      )
    }
    let french = WidgetStrings(locale: nil).isFrench
    return WidgetSnapshot(
      version: supportedVersion,
      generatedAt: base,
      locale: french ? "fr" : "en",
      timeZone: TimeZone.current.identifier,
      events: [
        event("preview-1", french ? "Algorithmique" : "Algorithms", "B204", -20, 90, "#3F51B5"),
        event("preview-2", french ? "Analyse" : "Calculus", "Amphi A", 85, 60, "#009688", tasks: 2),
        event("preview-3", french ? "Partiel de physique" : "Physics exam", "C112", 160, 120, "#E91E63", exam: true),
      ]
    )
  }
}
