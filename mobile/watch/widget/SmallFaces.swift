import SwiftUI
import WatchCore
import WidgetKit

/// What the small shapes show: the hour, what it means, and the room or the number of classes.
/// They have no place for a name.
private struct SmallText {
  let digits: String
  /// "AM" or "PM", with the 12-hour clock.
  let half: String?
  let notes: [String]
  /// The room or the number of classes, then the beginnings of the room, the longest first. Empty
  /// also while the watch hides the room.
  let rooms: [String]

  init?(_ card: FaceCard, isPrivate: Bool) {
    guard let hour = card.text.hourParts else { return nil }
    (digits, half) = hour
    notes = card.text.notes
    rooms = isPrivate ? [] : [card.text.small].compactMap { $0 } + card.text.smallCuts
  }

  var hour: String { [digits, half].compactMap { $0 }.joined(separator: " ") }

  /// Several begin together: a press opens the list, which shows them all.
  static func opens(_ card: FaceCard) -> WatchEvent? { card.others == 0 ? card.event : nil }
}

/// The hour in the middle, its day above, the room below. The room matters more than "AM" or "PM",
/// and is left out only when none of its beginnings fits. A number of classes that does not fit is a
/// sign with the number.
struct CircularFace: View {
  let card: FaceCard
  @Environment(\.redactionReasons) private var redaction
  @Environment(\.widgetRenderingMode) private var mode
  @Environment(\.isLuminanceReduced) private var isDimmed

  var body: some View {
    ZStack {
      if let event = card.event, mode == .fullColor {
        // With the wrist down, only the words stay lit.
        if !isDimmed { Circle().fill(Color(ClassColor(event.color).card)) }
      } else {
        AccessoryWidgetBackground()
      }
      GeometryReader { place in
        content(min(place.size.width, place.size.height))
          .frame(maxWidth: .infinity, maxHeight: .infinity)
      }
    }
    .faceStyle(card, opens: SmallText.opens(card))
    .containerBackground(.clear, for: .widget)
  }

  @ViewBuilder
  private func content(_ width: CGFloat) -> some View {
    if let text = SmallText(card, isPrivate: redaction.contains(.privacy)) {
      let choices = self.choices(text, width)
      ViewThatFits(in: .horizontal) {
        ForEach(choices.indices, id: \.self) { rows(choices[$0], text.digits, width) }
        if let last = choices.last { rows(last, text.digits, width).minimumScaleFactor(0.6) }
      }
    } else if let sign = card.sign {
      VStack(spacing: 0) {
        if card.isToCheck { FaceWarningSign().font(.system(size: width * 0.2)) }
        if sign == .noClass {
          Text(verbatim: (card.text.shortMessage ?? "").replacingOccurrences(of: " ", with: "\n"))
            .font(.system(size: width * 0.21, weight: .medium))
            .multilineTextAlignment(.center)
        } else {
          Image(systemName: sign.symbol).font(.system(size: width * 0.42)).widgetAccentable()
        }
      }
    }
  }

  /// What is around the hour.
  private struct Rows {
    let above: String?
    let below: Text?
    /// Of the line below, as a part of the width, when the usual one is too large.
    var size: CGFloat?
  }

  /// The most complete first.
  private func choices(_ text: SmallText, _ width: CGFloat) -> [Rows] {
    let notes: [String?] = text.notes.isEmpty ? [nil] : text.notes
    // Beside a room, "PM" has only the place of the day.
    var above = text.notes.isEmpty ? [text.half] : notes
    if card.others == 0, text.notes.isEmpty, text.half != nil { above.append(nil) }
    var choices: [Rows] = []
    for room in text.rooms {
      for line in above {
        choices.append(Rows(above: line, below: Text(verbatim: room)))
        choices.append(Rows(above: line, below: Text(verbatim: room), size: 0.2))
      }
      // "Amphi 12" and "Amphi 2…" need it. Under 8 points, nobody reads it at a glance.
      let smallest: CGFloat = 0.17
      if card.others == 0, width * smallest >= 8 {
        choices.append(Rows(above: above.last ?? nil, below: Text(verbatim: room), size: smallest))
      }
    }
    if card.others > 0, !text.rooms.isEmpty {
      let number = Text("\(Image(systemName: "square.stack.fill")) \(card.others + 1)")
      choices += above.map { Rows(above: $0, below: number) }
    }
    return choices + notes.map { Rows(above: $0, below: text.half.map { Text(verbatim: $0) }) }
  }

  private func rows(_ rows: Rows, _ hour: String, _ width: CGFloat) -> some View {
    let (above, below) = (rows.above, rows.below)
    let hasThree = (above != nil || card.isToCheck) && below != nil
    // The circle is narrower where the first and the last lines are.
    let edge = width * (hasThree ? 0.15 : rows.size == nil ? 0.1 : 0.07)
    return VStack(spacing: -width * 0.03) {
      if above != nil || card.isToCheck {
        HStack(spacing: 1) {
          if card.isToCheck { FaceWarningSign() }
          if let above { Text(verbatim: above) }
        }
        .font(.system(size: width * 0.22, weight: .medium))
        .padding(.horizontal, edge)
      }
      Text(verbatim: hour)
        .font(.system(size: width * 0.33, weight: .semibold))
        .monospacedDigit()
        .widgetAccentable()
      if let below {
        below
          .font(.system(size: width * (rows.size ?? (hasThree ? 0.22 : 0.25)), weight: .medium))
          .padding(.horizontal, edge)
      }
    }
    .lineLimit(1)
  }
}

/// The hour along the corner, and the rest in the curved label of the system.
struct CornerFace: View {
  let card: FaceCard
  @Environment(\.redactionReasons) private var redaction

  var body: some View {
    let hour = CornerHour(card: card).widgetCurvesContent()
    Group {
      if isAlone { hour } else { hour.widgetLabel { CornerLabel(card: card) } }
    }
    .faceStyle(card, opens: SmallText.opens(card))
    .containerBackground(.clear, for: .widget)
  }

  /// Nothing to say but the hour: an empty label would still take its place.
  private var isAlone: Bool {
    guard let text = SmallText(card, isPrivate: redaction.contains(.privacy)) else { return false }
    return text.notes.isEmpty && text.half == nil && text.rooms.isEmpty && !card.isToCheck
  }
}

struct CornerHour: View {
  let card: FaceCard

  var body: some View {
    Group {
      if let (digits, _) = card.text.hourParts {
        Text(verbatim: digits).font(.system(size: 20, weight: .semibold))
      } else if let sign = card.sign {
        Image(systemName: sign.symbol).font(.system(size: 22))
      }
    }
    .widgetAccentable()
  }
}

/// The longest first.
struct CornerLabel: View {
  let card: FaceCard
  @Environment(\.redactionReasons) private var redaction

  var body: some View {
    if let text = SmallText(card, isPrivate: redaction.contains(.privacy)) {
      let notes: [String?] = text.notes.isEmpty ? [nil] : text.notes
      let labels: [Text] =
        text.rooms.flatMap { room in notes.map { label([$0, text.half], room) } }
        + [label([notes.last ?? nil, text.half])]
      ViewThatFits(in: .horizontal) {
        ForEach(labels.indices, id: \.self) { labels[$0] }
      }
    } else {
      label([card.text.shortMessage])
    }
  }

  private func label(_ parts: [String?], _ room: String? = nil) -> Text {
    var words = parts.compactMap { $0 }.joined(separator: " ")
    // "Mar. B101", but "Fin, B101".
    if let room { words += (words.isEmpty ? "" : words.hasSuffix(".") ? " " : ", ") + room }
    let text = Text(verbatim: words)
    return card.isToCheck ? Text("\(Image(systemName: FaceWarningSign.symbol)) \(text)") : text
  }
}

/// One line of the system, above or around the hour of the watch.
struct InlineFace: View {
  let card: FaceCard
  @Environment(\.redactionReasons) private var redaction

  var body: some View {
    ViewThatFits(in: .horizontal) {
      // Not the sentences themselves: two equal ones stop the widget on watchOS 10.
      ForEach(sentences.indices, id: \.self) { index in
        let sentence = sentences[index]
        if card.isToCheck {
          Text("\(Image(systemName: FaceWarningSign.symbol)) \(Text(verbatim: sentence))")
        } else {
          Text(verbatim: sentence)
        }
      }
    }
    .faceStyle(card, opens: SmallText.opens(card))
    .containerBackground(.clear, for: .widget)
  }

  /// The longest first.
  private var sentences: [String] {
    guard let text = SmallText(card, isPrivate: redaction.contains(.privacy)) else {
      return [card.text.message ?? "", card.text.shortMessage ?? ""]
    }
    let hours = text.notes.isEmpty ? [text.hour] : text.notes.map { "\($0) \(text.hour)" }
    return text.rooms.flatMap { room in hours.map { "\($0), \(room)" } } + hours
  }
}
