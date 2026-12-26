import SwiftUI
import WidgetKit

struct EmptyEntry: TimelineEntry {
  let date: Date
}

struct EmptyProvider: TimelineProvider {
  func placeholder(in context: Context) -> EmptyEntry {
    EmptyEntry(date: Date())
  }

  func getSnapshot(in context: Context, completion: @escaping (EmptyEntry) -> Void) {
    completion(EmptyEntry(date: Date()))
  }

  func getTimeline(in context: Context, completion: @escaping (Timeline<EmptyEntry>) -> Void) {
    completion(Timeline(entries: [EmptyEntry(date: Date())], policy: .never))
  }
}

@main
struct TimeCalendarWatchWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "TimeCalendarWatchWidget", provider: EmptyProvider()) { _ in
      Text(verbatim: "TimeCalendar")
        .containerBackground(.clear, for: .widget)
    }
    .configurationDisplayName(Text(verbatim: "TimeCalendar"))
    .supportedFamilies([
      .accessoryCircular, .accessoryCorner, .accessoryInline, .accessoryRectangular,
    ])
  }
}
