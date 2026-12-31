import SwiftUI
import WatchCore

/// The next class, the rest of the day, then the days after, in one scroll.
struct LineList: View {
  let agenda: Agenda
  let notice: Notice?
  let words: WatchWords
  /// The line near which the list opens. Null: its start.
  let top: AgendaLine.ID?
  @Environment(\.dynamicTypeSize) private var textSize

  var body: some View {
    ScrollViewReader { reader in
      list.task {
        guard let top else { return }
        // The list does not move before it is on the screen.
        try? await Task.sleep(for: .milliseconds(500))
        reader.scrollTo(top, anchor: UnitPoint(x: 0.5, y: 0.2))
      }
    }
    .toolbar {
      // On the line of the clock, it takes no place from the next class.
      if let notice, textSize.isAccessibilitySize {
        ToolbarItem(placement: .topBarLeading) {
          NavigationLink(value: Route.notice) { WarningSign() }
            .accessibilityLabel(Text(verbatim: notice.spoken))
        }
      }
    }
  }

  private var list: some View {
    ScrollView {
      // The name of a day stays at the top while its classes go by.
      LazyVStack(alignment: .leading, spacing: 4, pinnedViews: .sectionHeaders) {
        if let notice, !textSize.isAccessibilitySize {
          NavigationLink(value: Route.notice) { NoticeLine(text: notice.short) }
            .buttonStyle(.plain)
            .accessibilityLabel(Text(verbatim: notice.spoken))
        }
        ForEach(agenda.parts(isLargestText: textSize.isAccessibilitySize), id: \.first?.id) { part in
          let day = part.first { $0.content == .day }
          Section {
            ForEach(part.filter { $0 != day }) { LineView(line: $0, words: words) }
          } header: {
            if let day {
              DayName(name: words.name(of: day.day, day.distance))
            }
          }
        }
        if let closing = agenda.closing(words) {
          Text(verbatim: closing)
            .font(.footnote)
            .foregroundStyle(Color(.secondary))
            .multilineTextAlignment(.center)
            .frame(maxWidth: .infinity)
            .padding(.vertical, 8)
        }
      }
    }
  }
}

private struct DayName: View {
  let name: String
  @Environment(\.accessibilityReduceTransparency) private var reduceTransparency
  @Environment(\.cardsAreBlack) private var isDimmed
  private let haloInset: CGFloat = 6

  var body: some View {
    let label = Text(verbatim: name).font(.headline)
    label
      .background {
        if reduceTransparency || isDimmed {
          Color.black
        } else {
          // The shadows widen the mask around each letter, leaving the label itself sharp.
          Rectangle()
            .fill(.ultraThinMaterial)
            .overlay(Color.black.opacity(0.8))
            .mask {
              label
                .padding(haloInset)
                .shadow(color: .black, radius: 1)
                .shadow(color: .black, radius: 2)
                .shadow(color: .black, radius: 3)
            }
            .padding(-haloInset)
            .allowsHitTesting(false)
        }
      }
      .padding(.leading, 2)
      .padding(.vertical, 2)
      .frame(maxWidth: .infinity, alignment: .leading)
      .accessibilityAddTraits(.isHeader)
  }
}

private struct LineView: View {
  let line: AgendaLine
  let words: WatchWords

  var body: some View {
    switch line.content {
    case .day:
      // The header of its part.
      EmptyView()
    case .inProgress(let event):
      NavigationLink(value: Route.event(event.uid)) { InProgressCard(event: event, words: words) }
        .buttonStyle(.plain)
    case .next(let event, let others, let hasDay):
      NavigationLink(value: Route.event(event.uid)) {
        ClassCard(
          event: event, others: others, isNext: true,
          day: hasDay ? DayOnCard(day: line.day, distance: line.distance) : nil, words: words)
      }
      .buttonStyle(.plain)
    case .later(let event):
      NavigationLink(value: Route.event(event.uid)) {
        ClassCard(event: event, others: 0, isNext: false, words: words)
      }
      .buttonStyle(.plain)
    case .free(let from, let to):
      Text(verbatim: words.free(from: from, to: to))
        .font(.footnote)
        .foregroundStyle(Color(.secondary))
        .frame(maxWidth: .infinity)
    case .notCertain:
      Label {
        Text(verbatim: words.openPhone)
      } icon: {
        Image(systemName: "iphone")
      }
      .font(.footnote)
      .foregroundStyle(Color(.secondary))
      .padding(.vertical, 4)
    case .allDay(let event):
      NavigationLink(value: Route.allDayEvent(event.uid)) {
        AllDayCard(event: event, days: words.days(event), words: words)
      }
      .buttonStyle(.plain)
    case .allDayBeforeNext(let events, let distance):
      if let first = events.first {
        let isOneDay = first.firstDay == first.lastDay
        NavigationLink(
          value: events.count == 1 ? Route.allDayEvent(first.uid) : .allDayBeforeNext
        ) {
          AllDayCard(
            event: first, others: events.count - 1, isShort: true,
            days: isOneDay
              ? words.name(of: first.firstDay, distance) : words.days(first),
            words: words)
        }
        .buttonStyle(.plain)
      }
    }
  }
}

/// The events of the days before the next class, when there are several.
struct AllDayList: View {
  let events: [AllDayEvent]
  let words: WatchWords

  var body: some View {
    ScrollView {
      LazyVStack(alignment: .leading, spacing: 4) {
        ForEach(events) { event in
          NavigationLink(value: Route.allDayEvent(event.uid)) {
            AllDayCard(
              event: event,
              days: event.firstDay == event.lastDay
                ? words.fullName(of: event.firstDay) : words.days(event),
              words: words)
          }
          .buttonStyle(.plain)
        }
      }
    }
  }
}

private struct NoticeLine: View {
  let text: String

  var body: some View {
    HStack(spacing: 4) {
      WarningSign()
      Text(verbatim: text)
        .lineLimit(1)
        .minimumScaleFactor(0.7)
    }
    .font(.caption2)
    .padding(.horizontal, 2)
  }
}

private struct WarningSign: View {
  var body: some View {
    Image(systemName: "exclamationmark.triangle.fill")
      .foregroundStyle(Color(.warning))
  }
}
