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
  /// Null also while the watch hides the room.
  let room: String?

  init?(_ card: FaceCard, isPrivate: Bool) {
    guard let hour = card.text.hourParts else { return nil }
    (digits, half) = hour
    notes = card.text.notes
    room = isPrivate ? nil : card.text.small
  }

  var hour: String { [digits, half].compactMap { $0 }.joined(separator: " ") }

  /// Several begin together: a press opens the list, which shows them all.
  static func opens(_ card: FaceCard) -> WatchEvent? { card.others == 0 ? card.event : nil }
}

/// The hour in the middle, its day above, the room below. A room that does not fit is left out. A
/// number of classes that does not fit is a sign with the number.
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
      let choices = self.choices(text)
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
    var isSmall = false
  }

  /// The most complete first.
  private func choices(_ text: SmallText) -> [Rows] {
    let above: [String?] = text.notes.isEmpty ? [nil] : text.notes
    var choices: [Rows] = []
    if let room = text.room {
      // "PM" has a line of its own, so it leaves no place for both a day and a room.
      for note in above where note == nil || text.half == nil {
        choices.append(Rows(above: note ?? text.half, below: Text(verbatim: room)))
        choices.append(Rows(above: note ?? text.half, below: Text(verbatim: room), isSmall: true))
      }
      if card.others > 0 {
        let number = Text("\(Image(systemName: "square.stack.fill")) \(card.others + 1)")
        choices += above.map { Rows(above: $0 ?? text.half, below: number) }
      }
    }
    return choices + above.map { Rows(above: $0, below: text.half.map { Text(verbatim: $0) }) }
  }

  private func rows(_ rows: Rows, _ hour: String, _ width: CGFloat) -> some View {
    let (above, below, isSmall) = (rows.above, rows.below, rows.isSmall)
    let hasThree = (above != nil || card.isToCheck) && below != nil
    // The circle is narrower where the first and the last lines are.
    let edge = width * (hasThree ? 0.15 : isSmall ? 0.07 : 0.1)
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
          .font(.system(size: width * (isSmall ? 0.2 : hasThree ? 0.22 : 0.25), weight: .medium))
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
    return text.notes.isEmpty && text.half == nil && text.room == nil && !card.isToCheck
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
      let (long, short) = (text.notes.first, text.notes.last)
      ViewThatFits(in: .horizontal) {
        if let room = text.room {
          if long != short { label([long, text.half], room) }
          label([short, text.half], room)
        }
        label([short, text.half])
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
    return (text.room.map { room in hours.map { "\($0), \(room)" } } ?? []) + hours
  }
}
