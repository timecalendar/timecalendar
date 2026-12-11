import SwiftUI
import WidgetKit

struct ScheduleEntry: TimelineEntry {
  let date: Date
  let snapshot: WidgetSnapshot?
}

/// One timeline per snapshot: an entry at every class start and end, an hour
/// before each start (when the pill switches to a live countdown), and at each
/// midnight, so the widget rolls over on its own. Countdowns tick through
/// `Text(_:style: .relative)`, not extra entries. The app reloads the timeline
/// whenever it publishes.
struct ScheduleProvider: TimelineProvider {
  static let horizon: TimeInterval = 30 * 60 * 60
  static let countdownWindow: TimeInterval = 60 * 60
  static let maxEntries = 120

  func placeholder(in context: Context) -> ScheduleEntry {
    ScheduleEntry(date: Date(), snapshot: .preview())
  }

  func getSnapshot(in context: Context, completion: @escaping (ScheduleEntry) -> Void) {
    let stored = SnapshotStore.load()
    let showPreview = context.isPreview && (stored?.events.isEmpty ?? true)
    completion(ScheduleEntry(date: Date(), snapshot: showPreview ? .preview() : stored))
  }

  func getTimeline(in context: Context, completion: @escaping (Timeline<ScheduleEntry>) -> Void) {
    let now = Date()
    let snapshot = SnapshotStore.load()
    let dates = Self.entryDates(now: now, snapshot: snapshot)
    let entries = dates.map { ScheduleEntry(date: $0, snapshot: snapshot) }
    // Ask again after the last entry (at least 15 minutes out, to stay inside
    // the WidgetKit reload budget); a timeline with nothing ahead waits out the
    // whole horizon. Publishing from the app reloads sooner.
    let last = dates.count > 1 ? dates[dates.count - 1] : now.addingTimeInterval(Self.horizon)
    let reload = max(last, now.addingTimeInterval(15 * 60))
    completion(Timeline(entries: entries, policy: .after(reload)))
  }

  static func entryDates(now: Date, snapshot: WidgetSnapshot?) -> [Date] {
    let calendar = snapshot?.calendar ?? .current
    let limit = now.addingTimeInterval(horizon)
    var dates: Set<Date> = [now]

    var midnight = calendar.startOfDay(for: now)
    for _ in 0..<2 {
      guard let next = calendar.date(byAdding: .day, value: 1, to: midnight) else { break }
      midnight = next
      dates.insert(midnight)
    }

    for event in snapshot?.events ?? [] where event.end > now {
      dates.insert(event.end)
      guard event.start > now else { continue }
      dates.insert(event.start)
      let countdown = event.start.addingTimeInterval(-countdownWindow)
      if countdown > now { dates.insert(countdown) }
    }

    return Array(dates.filter { $0 <= limit }.sorted().prefix(maxEntries))
  }
}

@main
struct TimeCalendarWidgetBundle: WidgetBundle {
  var body: some Widget {
    ScheduleWidget()
  }
}

struct ScheduleWidget: Widget {
  let kind = "TimeCalendarScheduleWidget"

  var body: some WidgetConfiguration {
    let strings = WidgetStrings(locale: nil)
    return StaticConfiguration(kind: kind, provider: ScheduleProvider()) { entry in
      ScheduleWidgetView(entry: entry)
    }
    .configurationDisplayName(strings.widgetName)
    .description(strings.widgetDescription)
    .supportedFamilies([
      .systemSmall,
      .systemMedium,
      .systemLarge,
      .systemExtraLarge,
      .accessoryInline,
      .accessoryCircular,
      .accessoryRectangular,
    ])
  }
}
