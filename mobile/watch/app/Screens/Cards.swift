import SwiftUI
import WatchCore

/// The day of a class whose card is not under the name of its day.
struct DayOnCard {
  let day: Day
  let distance: DayDistance
}

/// A class that did not begin: its hours, its name, then its room.
struct ClassCard: View {
  let event: WatchEvent
  /// How many others begin with it.
  let others: Int
  let isNext: Bool
  var day: DayOnCard?
  let words: WatchWords
  @Environment(\.dynamicTypeSize) private var textSize
  @Environment(\.cardsAreOld) private var isOld

  var body: some View {
    Card(color: event.color) {
      VStack(alignment: .leading, spacing: isNext ? 1 : 0) {
        HoursLine(event: event, others: others, day: day, words: words)
        name.privacySensitive()
        if let room = words.room(event.location) {
          place(Text(verbatim: room)).privacySensitive()
        }
      }
    }
    .accessibilityElement()
    .accessibilityLabel(
      Text(
        verbatim: words.spoken(
          event, isInProgress: false, others: others,
          day: day.map { words.name(of: $0.day, $0.distance) }, isOld: isOld)))
    .accessibilityAddTraits(.isButton)
  }

  @ViewBuilder
  private var name: some View {
    let text = Text(verbatim: words.title(event.title))
    if isNext {
      // A little smaller before it takes a second line, which could push the room off the screen.
      ViewThatFits(in: .horizontal) {
        text.font(.title3.weight(.semibold)).lineLimit(1)
        text.font(.headline).lineLimit(1)
        text.font(textSize.isAccessibilitySize ? .headline : .title3.weight(.semibold))
          .lineLimit(2).minimumScaleFactor(0.8)
      }
    } else {
      text.font(.headline).lineLimit(2)
    }
  }

  @ViewBuilder
  private func place(_ room: Text) -> some View {
    if isNext {
      ViewThatFits(in: .horizontal) {
        room.font(.body).lineLimit(1)
        room.font(.footnote).lineLimit(1)
        room.font(.body).lineLimit(2)
      }
    } else {
      room.font(.footnote).lineLimit(2)
    }
  }
}

/// The class in progress, on two short lines: the student is in its room already. With the
/// largest text it has one, so that the next class stays on the first screen.
struct InProgressCard: View {
  let event: WatchEvent
  let words: WatchWords
  @Environment(\.dynamicTypeSize) private var textSize
  @Environment(\.cardsAreOld) private var isOld

  var body: some View {
    let isOneLine = textSize.isAccessibilitySize
    Card(color: event.color) {
      VStack(alignment: .leading, spacing: 0) {
        HStack(spacing: 4) {
          if isOneLine {
            Text(verbatim: words.shortUntil(event.endsAt))
              .foregroundStyle(Color(.secondary))
              .fixedSize()
          }
          Text(verbatim: words.title(event.title))
            .fontWeight(.semibold)
            .lineLimit(1)
            .privacySensitive()
          if event.isExam { ExamMark(words: words, isShort: true) }
        }
        if !isOneLine {
          ViewThatFits(in: .horizontal) {
            endAndRoom(words.until(event.endsAt))
            endAndRoom(words.shortUntil(event.endsAt))
          }
          .lineLimit(1)
          .foregroundStyle(Color(.secondary))
          .privacySensitive()
        }
      }
      .font(.caption2)
    }
    .accessibilityElement()
    .accessibilityLabel(Text(verbatim: words.spoken(event, isInProgress: true, isOld: isOld)))
    .accessibilityAddTraits(.isButton)
  }

  /// The room has the right side of the line for itself. The end is never cut, a long room is.
  private func endAndRoom(_ end: String) -> some View {
    HStack(spacing: 0) {
      Text(verbatim: end).fixedSize()
      if let room = words.room(event.location) {
        Spacer(minLength: 8)
        Text(verbatim: room)
      }
    }
  }
}

/// An event of a whole day: its name, its days, then its place.
struct AllDayCard: View {
  let event: AllDayEvent
  var others = 0
  /// Above the next class it has one line for its name, no place, and no other line with the
  /// largest text.
  var isShort = false
  let days: String
  let words: WatchWords
  @Environment(\.dynamicTypeSize) private var textSize
  @Environment(\.cardsAreOld) private var isOld

  var body: some View {
    Card(color: event.color) {
      VStack(alignment: .leading, spacing: 0) {
        HStack(spacing: 4) {
          Text(verbatim: words.title(event.title))
            .fontWeight(.semibold)
            .lineLimit(isShort ? 1 : 2)
            .privacySensitive()
          if event.isExam { ExamMark(words: words, isShort: true) }
          if others > 0 { Text(verbatim: "+\(others)").layoutPriority(1) }
        }
        if !(isShort && textSize.isAccessibilitySize) {
          Text(verbatim: days)
            .foregroundStyle(Color(.secondary))
            .lineLimit(1)
            .minimumScaleFactor(0.7)
        }
        if !isShort, let room = words.room(event.location) {
          Text(verbatim: room).lineLimit(2).privacySensitive()
        }
      }
      .font(.caption2)
    }
    .accessibilityElement()
    .accessibilityLabel(
      Text(verbatim: words.spoken(event, days: days, others: others, isOld: isOld)))
    .accessibilityAddTraits(.isButton)
  }
}

/// The hours, and what must be seen before the name. The hour of the end goes first when there is
/// no room for all.
private struct HoursLine: View {
  let event: WatchEvent
  let others: Int
  let day: DayOnCard?
  let words: WatchWords

  var body: some View {
    let start = words.hour(event.startsAt)
    let long = day.map { "\(words.shortName(of: $0.day, $0.distance)) \(start)" }
    let short = day.map { $0.distance == .later ? "\(words.date($0.day)) \(start)" : long ?? start }
    let count = "+\(others)"
    let classes = "+\(words.classes(others))"
    ViewThatFits(in: .horizontal) {
      line(long ?? words.hours(event), isExamShort: false, others: classes)
      line(short ?? start, isExamShort: false, others: classes)
      line(short ?? start, isExamShort: false, others: count)
      line(short ?? start, isExamShort: true, others: classes)
      line(short ?? start, isExamShort: true, others: count)
      if let day {
        // The hour is never cut.
        VStack(alignment: .leading, spacing: 0) {
          Text(verbatim: words.shortName(of: day.day, day.distance))
            .fontWeight(.medium)
            .foregroundStyle(Color(.secondary))
          line(start, isExamShort: true, others: count)
        }
      }
    }
    .font(.caption)
  }

  private func line(_ hours: String, isExamShort: Bool, others text: String) -> some View {
    HStack(spacing: 5) {
      Text(verbatim: hours)
        .fontWeight(.medium)
        .monospacedDigit()
        .foregroundStyle(Color(.secondary))
      if event.isExam { ExamMark(words: words, isShort: isExamShort) }
      if others > 0 { Text(verbatim: text).fontWeight(.semibold) }
    }
    .lineLimit(1)
  }
}

/// An exam is a word on a rose shape, or a sign where the word has no place. Never a colour alone.
struct ExamMark: View {
  let words: WatchWords
  var isShort = false

  var body: some View {
    Group {
      if isShort {
        Image(systemName: "exclamationmark")
      } else {
        Text(verbatim: words.exam)
      }
    }
    .font(.caption2.weight(.semibold))
    .foregroundStyle(.black)
    .padding(.horizontal, 5)
    .background(Color(.exam), in: Capsule())
    .lineLimit(1)
    .fixedSize()
    .accessibilityElement()
    .accessibilityLabel(Text(verbatim: words.exam))
  }
}

extension EnvironmentValues {
  /// True while the wrist is down.
  @Entry var cardsAreBlack = false
  /// True with old data, for VoiceOver: the screen shows it once, above the cards.
  @Entry var cardsAreOld = false
}

/// The colour of a class behind its words, with a stronger bar at its left.
struct Card<Content: View>: View {
  let color: String
  @ViewBuilder let content: Content
  @Environment(\.cardsAreBlack) private var isBlack

  var body: some View {
    let colors = ClassColor(color)
    content
      .frame(maxWidth: .infinity, alignment: .leading)
      .padding(.leading, 8)
      .overlay(alignment: .leading) {
        Capsule().fill(Color(colors.mark)).frame(width: 3)
      }
      .padding(.vertical, 5)
      .padding(.horizontal, 7)
      // With the wrist down, only the words and the bar stay lit.
      .background(
        isBlack ? Color.black : Color(colors.card),
        in: RoundedRectangle(cornerRadius: 10, style: .continuous))
      .contentShape(Rectangle())
  }
}
