import SwiftUI
import WidgetKit

/// Another distinct day's events after the primary focused day.
struct NextDaySchedule {
  let day: Date
  let relation: DayRelation
  let events: [WidgetEvent]
}

/// Everything a family layout needs at one timeline instant.
struct WidgetContext {
  let now: Date
  let snapshot: WidgetSnapshot?
  let schedule: DaySchedule?
  let strings: WidgetStrings
  let format: WidgetFormat

  var calendar: Calendar { snapshot?.calendar ?? .current }

  var day: Date { schedule?.day ?? now }

  var dayLabel: String {
    switch schedule?.relation {
    case .tomorrow: return strings.tomorrow
    case .later: return format.weekdayLong(day).capitalized(with: format.locale)
    default: return strings.today
    }
  }

  var emptyMessage: String { snapshot == nil ? strings.openApp : strings.noUpcoming }

  var remainingEvents: [WidgetEvent] {
    guard let snapshot else { return [] }
    return snapshot.events
      .filter { $0.end > now }
      .sorted { $0.start == $1.start ? $0.uid < $1.uid : $0.start < $1.start }
  }

  var upcomingExams: [WidgetEvent] {
    remainingEvents.filter { $0.isExam }
  }

  /// The first distinct day with remaining events strictly after the primary
  /// focused day, used for next-day previews in Large and ExtraLarge layouts.
  var nextDaySchedule: NextDaySchedule? {
    guard let focusedDay = schedule?.day else { return nil }
    let later = remainingEvents.filter { event in
      let anchor = max(event.start, now)
      return !calendar.isDate(anchor, inSameDayAs: focusedDay) && anchor > focusedDay
    }
    guard let first = later.first else { return nil }
    let nextDay = calendar.startOfDay(for: max(first.start, now))
    let events = later.filter {
      calendar.isDate(max($0.start, now), inSameDayAs: nextDay)
    }
    return NextDaySchedule(
      day: nextDay,
      relation: dayRelation(for: nextDay),
      events: events
    )
  }

  func dayRelation(for date: Date) -> DayRelation {
    let today = calendar.startOfDay(for: now)
    let target = calendar.startOfDay(for: date)
    if calendar.isDate(target, inSameDayAs: today) {
      return .today
    }
    if let tomorrow = calendar.date(byAdding: .day, value: 1, to: today),
      calendar.isDate(target, inSameDayAs: tomorrow)
    {
      return .tomorrow
    }
    return .later
  }

  func relativeDayLabel(for date: Date) -> String {
    switch dayRelation(for: date) {
    case .today: return strings.today
    case .tomorrow: return strings.tomorrow
    case .later: return format.weekdayLong(date).capitalized(with: format.locale)
    }
  }

  func compactDayLabel(for date: Date) -> String {
    switch dayRelation(for: date) {
    case .today: return strings.today
    case .tomorrow: return strings.tomorrow
    case .later:
      let weekday = format.weekdayShort(date).capitalized(with: format.locale)
      return "\(weekday) \(format.dayMonth(date))"
    }
  }

  /// Header pill for Large and ExtraLarge layouts: current/next countdown when
  /// today still has classes, or "Done for today" once rolled to a later day
  /// or when today's synced snapshot has no remaining classes.
  var headerStatus: (text: Text, live: Bool)? {
    guard let schedule else {
      return snapshot == nil ? nil : (Text(strings.doneForToday), false)
    }
    if schedule.relation == .today, let focus = schedule.focus {
      return (status(for: focus), isLive(focus))
    }
    return (Text(strings.doneForToday), false)
  }

  /// Date label paired with `dayLabel` in headers without repeating the weekday.
  var headerDateLabel: String {
    if schedule?.relation == .later {
      return format.dayMonth(day)
    }
    let weekday = format.weekdayShort(day).capitalized(with: format.locale)
    return "\(weekday) \(format.dayMonth(day))"
  }

  /// "Now", a live "In 12 min" during the hour before, "14:00", "Tomorrow" or
  /// the weekday. The countdown ticks by itself; no timeline entry per minute.
  func status(for event: WidgetEvent) -> Text {
    if event.start <= now { return Text(strings.now) }
    switch schedule?.relation {
    case .tomorrow: return Text(strings.tomorrow)
    case .later: return Text(format.weekdayLong(event.start).capitalized(with: format.locale))
    default:
      if event.start.timeIntervalSince(now) <= ScheduleProvider.countdownWindow {
        return Text(strings.inPrefix) + Text(event.start, style: .relative)
      }
      return Text(format.time(event.start))
    }
  }

  func tasks(for event: WidgetEvent) -> String? {
    event.pendingTasksCount > 0 ? strings.tasks(event.pendingTasksCount) : nil
  }

  func isLive(_ event: WidgetEvent) -> Bool { event.start <= now }
}

private extension WidgetStrings {
  func nowTitle(_ title: String) -> String {
    isFrench ? "En cours : \(title)" : "Now: \(title)"
  }
  var doneForToday: String {
    isFrench ? "Terminé pour aujourd’hui" : "Done for today"
  }
  var upcomingExam: String {
    isFrench ? "Prochain examen" : "Upcoming exam"
  }
  var upcomingExams: String {
    isFrench ? "Examens à venir" : "Upcoming exams"
  }
  var noOtherClassesThisWeek: String {
    isFrench
      ? "Aucun autre cours ni examen cette semaine"
      : "No other classes or exams this week"
  }
  func moreExams(_ count: Int) -> String {
    if isFrench {
      return count == 1 ? "+1 autre examen" : "+\(count) autres examens"
    }
    return count == 1 ? "+1 more exam" : "+\(count) more exams"
  }
}

struct ScheduleWidgetView: View {
  let entry: ScheduleEntry
  @Environment(\.widgetFamily) private var family

  private var context: WidgetContext {
    let snapshot = entry.snapshot
    return WidgetContext(
      now: entry.date,
      snapshot: snapshot,
      schedule: snapshot.flatMap {
        DaySchedule.at(entry.date, events: $0.events, calendar: $0.calendar)
      },
      strings: WidgetStrings(locale: snapshot?.locale),
      format: WidgetFormat(snapshot: snapshot)
    )
  }

  var body: some View {
    let resolved = self.context
    layout(resolved)
      .scheduleWidgetBackground(family)
      .environment(\.locale, resolved.format.locale)
      .environment(\.timeZone, resolved.format.timeZone)
  }

  @ViewBuilder
  private func layout(_ context: WidgetContext) -> some View {
    switch family {
    case .accessoryInline: InlineScheduleView(context: context)
    case .accessoryCircular: CircularScheduleView(context: context)
    case .accessoryRectangular: RectangularScheduleView(context: context)
    case .systemMedium: MediumScheduleView(context: context)
    case .systemLarge: LargeScheduleView(context: context)
    case .systemExtraLarge: ExtraLargeScheduleView(context: context)
    default: SmallScheduleView(context: context)
    }
  }
}

// MARK: - Shared pieces

struct StatusPill: View {
  let text: Text
  let live: Bool
  @Environment(\.widgetRenderingMode) private var renderingMode

  var body: some View {
    // Tinted and clear (accented/vibrant) modes flatten fills to one tint, so a
    // filled capsule would swallow its own label: outline it there instead.
    let fullColor = renderingMode == .fullColor
    text
      .font(.caption2.weight(.semibold))
      .lineLimit(1)
      .minimumScaleFactor(0.8)
      .padding(.horizontal, 6)
      .padding(.vertical, 2)
      .foregroundStyle(fullColor && live ? Color.white : Color.timeCalendarAccent)
      .background {
        if fullColor {
          Capsule(style: .continuous)
            .fill(Color.timeCalendarAccent.opacity(live ? 1 : 0.15))
        } else {
          Capsule(style: .continuous)
            .strokeBorder(Color.timeCalendarAccent, lineWidth: 1)
        }
      }
      .widgetAccentable()
  }
}

struct EventAccentBar: View {
  let color: String

  var body: some View {
    RoundedRectangle(cornerRadius: 2, style: .continuous)
      .fill(Color(eventHex: color))
      .frame(width: 4)
  }
}

struct ExamMark: View {
  var body: some View {
    Image(systemName: "exclamationmark.circle.fill")
      .foregroundStyle(Color.timeCalendarAccent)
      .widgetAccentable()
  }
}

struct ExamPill: View {
  let label: String
  @Environment(\.widgetRenderingMode) private var renderingMode

  var body: some View {
    let fullColor = renderingMode == .fullColor
    HStack(spacing: 2) {
      Image(systemName: "exclamationmark.circle.fill")
        .font(.system(size: 9, weight: .semibold))
      Text(label)
        .font(.caption2.weight(.semibold))
    }
    .lineLimit(1)
    .fixedSize()
    .padding(.horizontal, 5)
    .padding(.vertical, 1.5)
    .foregroundStyle(Color.timeCalendarAccent)
    .background {
      if fullColor {
        Capsule(style: .continuous)
          .fill(Color.timeCalendarAccent.opacity(0.14))
      } else {
        Capsule(style: .continuous)
          .strokeBorder(Color.timeCalendarAccent, lineWidth: 1)
      }
    }
    .widgetAccentable()
  }
}

struct TaskCountPill: View {
  let count: Int
  @Environment(\.widgetRenderingMode) private var renderingMode

  var body: some View {
    let fullColor = renderingMode == .fullColor
    HStack(spacing: 2) {
      Image(systemName: "checklist")
        .font(.system(size: 9, weight: .semibold))
      Text("\(count)")
        .font(.caption2.weight(.semibold))
    }
    .lineLimit(1)
    .fixedSize()
    .padding(.horizontal, 5)
    .padding(.vertical, 1.5)
    .foregroundStyle(fullColor ? Color.secondary : Color.timeCalendarAccent)
    .background {
      if fullColor {
        Capsule(style: .continuous)
          .fill(Color.primary.opacity(0.08))
      } else {
        Capsule(style: .continuous)
          .strokeBorder(Color.timeCalendarAccent.opacity(0.75), lineWidth: 1)
      }
    }
    .widgetAccentable()
  }
}

struct EmptyScheduleView: View {
  let context: WidgetContext

  var body: some View {
    VStack(alignment: .leading, spacing: 4) {
      Image(systemName: "calendar.badge.checkmark")
        .font(.title3)
        .foregroundStyle(Color.timeCalendarAccent)
        .widgetAccentable()
      Text(context.emptyMessage)
        .font(.footnote.weight(.semibold))
        .foregroundStyle(.secondary)
        .lineLimit(2)
    }
    .frame(maxWidth: .infinity, alignment: .leading)
  }
}

/// The facts under a title, each its own text with a gap between them. When the
/// row is too narrow, the tasks shorten first, then the room, never the time.
struct EventDetailLine: View {
  var day: String? = nil
  var time: String? = nil
  var location: String? = nil
  var tasks: String? = nil

  var body: some View {
    HStack(alignment: .firstTextBaseline, spacing: 8) {
      if let day { Text(day).layoutPriority(2) }
      if let time { Text(time).layoutPriority(2) }
      if let location, !location.isEmpty { Text(location).layoutPriority(1) }
      if let tasks { Text(tasks) }
    }
    .lineLimit(1)
    .accessibilityElement(children: .combine)
  }
}

/// A tappable event: a `Link` into the event details screen when the scheme is known.
struct EventLink<Content: View>: View {
  let event: WidgetEvent
  @ViewBuilder let content: () -> Content

  var body: some View {
    if let url = SnapshotStore.url(for: event) {
      Link(destination: url) { content() }
    } else {
      content()
    }
  }
}

// MARK: - Home Screen

struct SmallScheduleView: View {
  let context: WidgetContext

  var body: some View {
    let focus = context.schedule?.focus
    VStack(alignment: .leading, spacing: 0) {
      HStack(alignment: .firstTextBaseline, spacing: 4) {
        Text(context.format.weekdayShort(context.day).uppercased(with: context.format.locale))
          .font(.caption.weight(.bold))
          .foregroundStyle(Color.timeCalendarAccent)
          .widgetAccentable()
        Spacer(minLength: 4)
        if let focus {
          StatusPill(text: context.status(for: focus), live: context.isLive(focus))
        }
      }
      Text(context.format.dayNumber(context.day))
        .font(.system(.title, design: .rounded).weight(.semibold))
        .lineLimit(1)
      Spacer(minLength: 6)
      if let focus {
        HStack(alignment: .top, spacing: 6) {
          EventAccentBar(color: focus.color)
          VStack(alignment: .leading, spacing: 1) {
            HStack(spacing: 3) {
              if focus.isExam { ExamMark().font(.caption2) }
              Text(context.strings.title(focus))
                .font(.subheadline.weight(.semibold))
                .lineLimit(2)
            }
            Text(context.format.timeRange(focus))
              .font(.caption)
              .foregroundStyle(.secondary)
              .lineLimit(1)
            if focus.location?.isEmpty == false || focus.pendingTasksCount > 0 {
              EventDetailLine(location: focus.location, tasks: context.tasks(for: focus))
                .font(.caption2)
                .foregroundStyle(.secondary)
            }
          }
        }
        .fixedSize(horizontal: false, vertical: true)
        let others = (context.schedule?.events.count ?? 1) - 1
        if others > 0 {
          Text(context.strings.moreEvents(others))
            .font(.caption2.weight(.medium))
            .foregroundStyle(.secondary)
            .lineLimit(1)
            .padding(.top, 4)
        }
      } else {
        EmptyScheduleView(context: context)
      }
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    .widgetURL(focus.flatMap { SnapshotStore.url(for: $0) })
  }
}

struct MediumScheduleView: View {
  let context: WidgetContext
  static let rows = 3

  var body: some View {
    HStack(alignment: .top, spacing: 12) {
      VStack(alignment: .leading, spacing: 0) {
        Text(context.format.weekdayShort(context.day).uppercased(with: context.format.locale))
          .font(.caption.weight(.bold))
          .foregroundStyle(Color.timeCalendarAccent)
          .widgetAccentable()
        Text(context.format.dayNumber(context.day))
          .font(.system(.largeTitle, design: .rounded).weight(.semibold))
          .lineLimit(1)
          .minimumScaleFactor(0.7)
        Spacer(minLength: 4)
        Text(context.dayLabel)
          .font(.caption.weight(.semibold))
          .lineLimit(1)
          .minimumScaleFactor(0.8)
        if let schedule = context.schedule {
          Text(context.strings.classes(schedule.events.count))
            .font(.caption2)
            .foregroundStyle(.secondary)
            .lineLimit(1)
        }
      }
      .frame(width: 72, alignment: .leading)
      .frame(maxHeight: .infinity, alignment: .topLeading)

      if let schedule = context.schedule {
        VStack(alignment: .leading, spacing: 2) {
          ForEach(Array(schedule.events.prefix(Self.rows))) { event in
            EventLink(event: event) {
              MediumEventRow(
                context: context,
                event: event,
                highlighted: event.uid == schedule.focus?.uid
              )
            }
          }
          Spacer(minLength: 0)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
      } else {
        EmptyScheduleView(context: context)
          .frame(maxHeight: .infinity)
      }
    }
  }
}

struct MediumEventRow: View {
  let context: WidgetContext
  let event: WidgetEvent
  let highlighted: Bool

  var body: some View {
    HStack(spacing: 8) {
      EventAccentBar(color: event.color)
      VStack(alignment: .leading, spacing: 0) {
        HStack(spacing: 3) {
          if event.isExam { ExamMark().font(.caption2) }
          Text(context.strings.title(event))
            .font(.footnote.weight(.semibold))
            .lineLimit(1)
        }
        EventDetailLine(
          time: context.format.timeRange(event),
          location: event.location,
          tasks: context.tasks(for: event)
        )
        .font(.caption2)
        .foregroundStyle(.secondary)
      }
      Spacer(minLength: 4)
      if highlighted {
        StatusPill(text: context.status(for: event), live: context.isLive(event))
      }
    }
    .padding(.vertical, 4)
    .padding(.horizontal, 6)
    .background(
      RoundedRectangle(cornerRadius: 8, style: .continuous)
        .fill(highlighted ? Color(eventHex: event.color).opacity(0.14) : Color.clear)
    )
    .fixedSize(horizontal: false, vertical: true)
  }
}

struct DayScheduleHeader: View {
  let context: WidgetContext

  var body: some View {
    HStack(alignment: .center, spacing: 8) {
      VStack(alignment: .leading, spacing: 1) {
        HStack(alignment: .firstTextBaseline, spacing: 5) {
          Text(context.dayLabel)
            .font(.headline.weight(.bold))
            .lineLimit(1)
          Text(context.headerDateLabel)
            .font(.caption.weight(.semibold))
            .foregroundStyle(Color.timeCalendarAccent)
            .widgetAccentable()
            .lineLimit(1)
        }
        if let schedule = context.schedule {
          Text(context.strings.classes(schedule.events.count))
            .font(.caption2)
            .foregroundStyle(.secondary)
            .lineLimit(1)
        }
      }
      Spacer(minLength: 4)
      if let headerStatus = context.headerStatus {
        StatusPill(text: headerStatus.text, live: headerStatus.live)
      }
    }
  }
}

struct ScheduleEventRow: View {
  let context: WidgetContext
  let event: WidgetEvent
  let highlighted: Bool
  @Environment(\.widgetRenderingMode) private var renderingMode

  var body: some View {
    let fullColor = renderingMode == .fullColor
    HStack(spacing: 8) {
      EventAccentBar(color: event.color)
      VStack(alignment: .leading, spacing: 1) {
        HStack(spacing: 4) {
          Text(context.strings.title(event))
            .font(.footnote.weight(.semibold))
            .foregroundStyle(.primary)
            .lineLimit(1)
          if event.isExam {
            ExamPill(label: context.strings.exam)
          }
        }
        EventDetailLine(time: context.format.timeRange(event), location: event.location)
          .font(.caption2)
          .foregroundStyle(.secondary)
      }
      Spacer(minLength: 4)
      if event.pendingTasksCount > 0 {
        TaskCountPill(count: event.pendingTasksCount)
      }
    }
    .padding(.vertical, 3.5)
    .padding(.horizontal, 6)
    .background {
      if highlighted {
        if fullColor {
          RoundedRectangle(cornerRadius: 8, style: .continuous)
            .fill(Color(eventHex: event.color).opacity(0.14))
        } else {
          RoundedRectangle(cornerRadius: 8, style: .continuous)
            .strokeBorder(Color.timeCalendarAccent.opacity(0.5), lineWidth: 1)
        }
      }
    }
    .fixedSize(horizontal: false, vertical: true)
  }
}

struct ExamSummaryRow: View {
  let context: WidgetContext
  let event: WidgetEvent
  var includeDay: Bool = true

  var body: some View {
    HStack(spacing: 8) {
      EventAccentBar(color: event.color)
      VStack(alignment: .leading, spacing: 1) {
        Text(context.strings.title(event))
          .font(.caption.weight(.semibold))
          .foregroundStyle(.primary)
          .lineLimit(1)
        EventDetailLine(
          day: includeDay ? context.compactDayLabel(for: event.start) : nil,
          time: context.format.time(event.start),
          location: event.location
        )
        .font(.caption2)
        .foregroundStyle(.secondary)
      }
      Spacer(minLength: 4)
      if event.pendingTasksCount > 0 {
        TaskCountPill(count: event.pendingTasksCount)
      }
    }
    .padding(.vertical, 2.5)
    .padding(.horizontal, 6)
    .fixedSize(horizontal: false, vertical: true)
  }
}

struct LargeScheduleView: View {
  let context: WidgetContext
  static let rowsWithFooter = 5
  static let rowsWithoutFooter = 6

  var body: some View {
    VStack(alignment: .leading, spacing: 6) {
      DayScheduleHeader(context: context)

      if let schedule = context.schedule {
        let nextDay = context.nextDaySchedule
        let baseVisible = Array(schedule.events.prefix(Self.rowsWithFooter))
        let baseVisibleUIDs = Set(baseVisible.map(\.uid))
        let footerExam = context.upcomingExams.first { !baseVisibleUIDs.contains($0.uid) }
        let hasFooter = footerExam != nil || nextDay != nil
        let visibleEvents = hasFooter
          ? baseVisible
          : Array(schedule.events.prefix(Self.rowsWithoutFooter))
        let overflow = schedule.events.count - visibleEvents.count

        Divider()

        VStack(alignment: .leading, spacing: 2) {
          ForEach(visibleEvents) { event in
            EventLink(event: event) {
              ScheduleEventRow(
                context: context,
                event: event,
                highlighted: event.uid == schedule.focus?.uid
              )
            }
          }
          if !hasFooter, overflow > 0 {
            Text(context.strings.moreEvents(overflow))
              .font(.caption2.weight(.medium))
              .foregroundStyle(.secondary)
              .lineLimit(1)
              .padding(.leading, 6)
              .padding(.top, 2)
          }
        }

        Spacer(minLength: 0)

        if let footerExam {
          Divider()
          LargeExamFooter(context: context, exam: footerExam)
        } else if let nextDay, let first = nextDay.events.first {
          Divider()
          LargeNextDayFooter(context: context, nextDay: nextDay, firstEvent: first)
        }
      } else {
        Spacer(minLength: 0)
        EmptyScheduleView(context: context)
        Spacer(minLength: 0)
      }
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
  }
}

struct LargeExamFooter: View {
  let context: WidgetContext
  let exam: WidgetEvent

  var body: some View {
    VStack(alignment: .leading, spacing: 3) {
      HStack(spacing: 4) {
        ExamMark().font(.caption2)
        Text(context.strings.upcomingExam)
          .font(.caption2.weight(.semibold))
          .foregroundStyle(Color.timeCalendarAccent)
          .widgetAccentable()
          .lineLimit(1)
        Spacer(minLength: 4)
        Text(context.compactDayLabel(for: exam.start))
          .font(.caption2.weight(.medium))
          .foregroundStyle(.secondary)
          .lineLimit(1)
      }
      EventLink(event: exam) {
        ExamSummaryRow(context: context, event: exam, includeDay: false)
      }
    }
  }
}

struct LargeNextDayFooter: View {
  let context: WidgetContext
  let nextDay: NextDaySchedule
  let firstEvent: WidgetEvent

  var body: some View {
    VStack(alignment: .leading, spacing: 3) {
      HStack(spacing: 4) {
        Image(systemName: "calendar")
          .font(.caption2)
          .foregroundStyle(.secondary)
        HStack(alignment: .firstTextBaseline, spacing: 5) {
          Text(context.relativeDayLabel(for: nextDay.day))
            .font(.caption2.weight(.semibold))
          Text(context.format.dayMonth(nextDay.day))
            .font(.caption2)
        }
        .foregroundStyle(.secondary)
        .lineLimit(1)
        Spacer(minLength: 4)
        Text(context.strings.classes(nextDay.events.count))
          .font(.caption2)
          .foregroundStyle(.secondary)
          .lineLimit(1)
      }
      EventLink(event: firstEvent) {
        ScheduleEventRow(context: context, event: firstEvent, highlighted: false)
      }
    }
  }
}

struct ExtraLargeScheduleView: View {
  let context: WidgetContext
  static let leftColumnRows = 5
  static let rightColumnFullRows = 5
  static let maxCombinedExams = 3
  static let maxFullExams = 5

  var body: some View {
    if let schedule = context.schedule {
      HStack(alignment: .top, spacing: 14) {
        leftColumn(schedule: schedule)
          .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)

        Divider()

        rightColumn()
          .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
      }
      .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    } else {
      VStack(alignment: .leading, spacing: 8) {
        DayScheduleHeader(context: context)
        Spacer(minLength: 0)
        EmptyScheduleView(context: context)
        Spacer(minLength: 0)
      }
      .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    }
  }

  @ViewBuilder
  private func leftColumn(schedule: DaySchedule) -> some View {
    let visible = Array(schedule.events.prefix(Self.leftColumnRows))
    let overflow = schedule.events.count - visible.count

    VStack(alignment: .leading, spacing: 6) {
      DayScheduleHeader(context: context)
      Divider()
      VStack(alignment: .leading, spacing: 2) {
        ForEach(visible) { event in
          EventLink(event: event) {
            ScheduleEventRow(
              context: context,
              event: event,
              highlighted: event.uid == schedule.focus?.uid
            )
          }
        }
        if overflow > 0 {
          Text(context.strings.moreEvents(overflow))
            .font(.caption2.weight(.medium))
            .foregroundStyle(.secondary)
            .lineLimit(1)
            .padding(.leading, 6)
            .padding(.top, 2)
        }
      }
      Spacer(minLength: 0)
    }
  }

  @ViewBuilder
  private func rightColumn() -> some View {
    let exams = context.upcomingExams
    let nextDay = context.nextDaySchedule

    VStack(alignment: .leading, spacing: 8) {
      if !exams.isEmpty, let nextDay {
        let shownExams = Array(exams.prefix(Self.maxCombinedExams))
        let examOverflow = exams.count - shownExams.count
        let nextDayLimit = shownExams.count >= Self.maxCombinedExams ? 2 : 3
        examsSection(shownExams, overflow: examOverflow)
        Divider()
        nextDaySection(nextDay, limit: nextDayLimit)
      } else if let nextDay {
        nextDaySection(nextDay, limit: Self.rightColumnFullRows)
      } else if !exams.isEmpty {
        let shownExams = Array(exams.prefix(Self.maxFullExams))
        let examOverflow = exams.count - shownExams.count
        examsSection(shownExams, overflow: examOverflow)
      } else {
        Spacer(minLength: 0)
        VStack(alignment: .leading, spacing: 4) {
          Image(systemName: "calendar.badge.checkmark")
            .font(.title3)
            .foregroundStyle(Color.timeCalendarAccent)
            .widgetAccentable()
          Text(context.strings.noOtherClassesThisWeek)
            .font(.footnote.weight(.semibold))
            .foregroundStyle(.secondary)
            .lineLimit(2)
        }
      }
      Spacer(minLength: 0)
    }
  }

  @ViewBuilder
  private func examsSection(_ exams: [WidgetEvent], overflow: Int) -> some View {
    VStack(alignment: .leading, spacing: 4) {
      HStack(spacing: 4) {
        ExamMark().font(.caption)
        Text(context.strings.upcomingExams)
          .font(.caption.weight(.bold))
          .foregroundStyle(Color.timeCalendarAccent)
          .widgetAccentable()
          .lineLimit(1)
        Spacer(minLength: 4)
        if overflow > 0 {
          Text(context.strings.moreExams(overflow))
            .font(.caption2)
            .foregroundStyle(.secondary)
            .lineLimit(1)
        }
      }
      VStack(alignment: .leading, spacing: 2) {
        ForEach(exams) { exam in
          EventLink(event: exam) {
            ExamSummaryRow(context: context, event: exam, includeDay: true)
          }
        }
      }
    }
  }

  @ViewBuilder
  private func nextDaySection(_ nextDay: NextDaySchedule, limit: Int) -> some View {
    let visible = Array(nextDay.events.prefix(limit))
    let overflow = nextDay.events.count - visible.count

    VStack(alignment: .leading, spacing: 4) {
      HStack(spacing: 4) {
        Image(systemName: "calendar")
          .font(.caption)
          .foregroundStyle(.secondary)
        HStack(alignment: .firstTextBaseline, spacing: 5) {
          Text(context.relativeDayLabel(for: nextDay.day))
            .font(.caption.weight(.bold))
          Text(context.format.dayMonth(nextDay.day))
            .font(.caption)
            .foregroundStyle(.secondary)
        }
        .lineLimit(1)
        Spacer(minLength: 4)
        Text(context.strings.classes(nextDay.events.count))
          .font(.caption2)
          .foregroundStyle(.secondary)
          .lineLimit(1)
      }
      VStack(alignment: .leading, spacing: 2) {
        ForEach(visible) { event in
          EventLink(event: event) {
            ScheduleEventRow(context: context, event: event, highlighted: false)
          }
        }
        if overflow > 0 {
          Text(context.strings.moreEvents(overflow))
            .font(.caption2.weight(.medium))
            .foregroundStyle(.secondary)
            .lineLimit(1)
            .padding(.leading, 6)
            .padding(.top, 2)
        }
      }
    }
  }
}

// MARK: - Lock Screen

struct InlineScheduleView: View {
  let context: WidgetContext

  var body: some View {
    if let focus = context.schedule?.focus {
      let title = context.strings.title(focus)
      let text = context.isLive(focus)
        ? context.strings.nowTitle(title)
        : context.schedule?.relation == .today
          ? "\(context.format.time(focus.start)) \(title)"
          : "\(context.dayLabel) \(context.format.time(focus.start)) \(title)"
      Label {
        Text(text).privacySensitive()
      } icon: {
        Image(systemName: focus.isExam ? "exclamationmark.circle" : "graduationcap")
      }
      .widgetURL(SnapshotStore.url(for: focus))
    } else {
      Label {
        Text(context.emptyMessage)
      } icon: {
        Image(systemName: "calendar")
      }
    }
  }
}

struct CircularScheduleView: View {
  let context: WidgetContext

  var body: some View {
    if let focus = context.schedule?.focus {
      Group {
        if context.isLive(focus), focus.start < focus.end {
          ProgressView(timerInterval: focus.start...focus.end, countsDown: false) {
            Text(context.strings.title(focus))
          } currentValueLabel: {
            CircularLabel(symbol: "clock.fill", text: context.format.time(focus.end))
          }
          .progressViewStyle(.circular)
        } else if context.schedule?.relation == .today,
          focus.start.timeIntervalSince(context.now) <= 3600
        {
          // The ring drains over the hour before the class starts.
          ProgressView(
            timerInterval: focus.start.addingTimeInterval(-3600)...focus.start,
            countsDown: true
          ) {
            Text(context.strings.title(focus))
          } currentValueLabel: {
            CircularLabel(symbol: "graduationcap.fill", text: context.format.time(focus.start))
          }
          .progressViewStyle(.circular)
        } else {
          ZStack {
            AccessoryWidgetBackground()
            CircularLabel(
              symbol: "graduationcap.fill",
              text: context.format.time(focus.start),
              caption: context.schedule?.relation == .today
                ? nil : context.format.weekdayShort(focus.start)
            )
          }
        }
      }
      .widgetAccentable()
      .widgetURL(SnapshotStore.url(for: focus))
    } else {
      ZStack {
        AccessoryWidgetBackground()
        Image(systemName: "calendar")
          .font(.title3)
      }
    }
  }
}

struct CircularLabel: View {
  let symbol: String
  let text: String
  var caption: String? = nil

  var body: some View {
    VStack(spacing: 0) {
      if let caption {
        Text(caption)
          .font(.system(size: 10, weight: .semibold))
          .lineLimit(1)
      } else {
        Image(systemName: symbol)
          .font(.system(size: 11, weight: .semibold))
      }
      Text(text)
        .font(.system(size: 12, weight: .bold, design: .rounded))
        .lineLimit(1)
        .minimumScaleFactor(0.6)
    }
    .padding(.horizontal, 4)
  }
}

struct RectangularScheduleView: View {
  let context: WidgetContext

  var body: some View {
    if let focus = context.schedule?.focus {
      VStack(alignment: .leading, spacing: 1) {
        HStack(spacing: 4) {
          Image(systemName: focus.isExam ? "exclamationmark.circle.fill" : "graduationcap.fill")
          if focus.isExam { Text(context.strings.exam).layoutPriority(1) }
          context.status(for: focus)
        }
        .lineLimit(1)
        .font(.caption.weight(.semibold))
        .widgetAccentable()
        Text(context.strings.title(focus))
          .font(.headline)
          .lineLimit(1)
          .privacySensitive()
        EventDetailLine(
          time: context.format.timeRange(focus),
          location: focus.location,
          tasks: context.tasks(for: focus)
        )
        .font(.caption)
        .foregroundStyle(.secondary)
        .privacySensitive()
      }
      .frame(maxWidth: .infinity, alignment: .leading)
      .widgetURL(SnapshotStore.url(for: focus))
    } else {
      VStack(alignment: .leading, spacing: 2) {
        Label(context.strings.today, systemImage: "calendar")
          .font(.caption.weight(.semibold))
          .widgetAccentable()
        Text(context.emptyMessage)
          .font(.headline)
          .lineLimit(2)
      }
      .frame(maxWidth: .infinity, alignment: .leading)
    }
  }
}
