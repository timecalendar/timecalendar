import SwiftUI
import WatchCore
import WidgetKit

/// The hour, the name of the class, then its room. The name is the largest, and the first to be
/// shortened.
struct RectangularFace: View {
  let card: FaceCard
  @Environment(\.isLuminanceReduced) private var isDimmed

  var body: some View {
    Group {
      if let name = card.text.name, let event = card.event {
        HStack(spacing: 6) {
          Capsule()
            .fill(Color(ClassColor(event.color).mark))
            .frame(width: 3)
            .widgetAccentable()
          lines(name)
        }
      } else {
        message
      }
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
    .faceStyle(card, opens: card.event)
    .containerBackground(for: .widget) {
      // Behind the card of the Smart Stack. A watch face has no background here.
      if let event = card.event, !isDimmed {
        Color(ClassColor(event.color).card)
      } else {
        Color.black
      }
    }
  }

  /// The first one whose words are whole. A long room takes a second line before a long name does,
  /// and on a small watch the two lines of a name are smaller.
  @ViewBuilder
  private func lines(_ name: String) -> some View {
    if let room = card.text.room {
      ViewThatFits(in: .horizontal) {
        lines(name, .title3, room, .body)
        lines(name, .title3, room, .footnote)
        lines(name, .headline, room, .footnote)
        lines(name, .headline, room, .footnote, roomLines: 2)
        lines(name, .caption, room, .footnote)
        ViewThatFits(in: .vertical) {
          lines(name, .headline, nameLines: 2, room, .footnote)
          lines(name, .caption2, nameLines: 2, room, .footnote)
        }
      }
    } else {
      lines(name, .title3, nameLines: 2, nil, .footnote)
    }
  }

  private func lines(
    _ name: String, _ nameFont: Font, nameLines: Int = 1, _ room: String?, _ roomFont: Font,
    roomLines: Int = 1
  ) -> some View {
    VStack(alignment: .leading, spacing: 0) {
      HourLine(card: card).anyWidth()
      Text(verbatim: name)
        .font(nameFont.weight(.semibold))
        .lineLimit(nameLines)
        .anyWidth(nameLines > 1)
        .privacySensitive()
      if let room {
        Text(verbatim: room)
          .font(roomFont)
          .lineLimit(roomLines)
          .anyWidth(nameLines > 1 || roomLines > 1)
          .privacySensitive()
      }
    }
    .frame(maxWidth: .infinity, alignment: .leading)
  }

  private var message: some View {
    HStack(spacing: 8) {
      if let sign = card.sign {
        Image(systemName: card.isToCheck ? FaceWarningSign.symbol : sign.symbol)
          .font(.title2)
          .foregroundStyle(Color(card.isToCheck ? .warning : .secondary))
          .widgetAccentable()
      }
      Text(verbatim: card.text.message ?? "")
        .font(.headline)
        .lineLimit(3)
        .minimumScaleFactor(0.8)
    }
  }
}

/// The hour, and what must be seen before the name.
private struct HourLine: View {
  let card: FaceCard

  var body: some View {
    let text = card.text
    let short = [text.notes.last, text.hour].compactMap { $0 }.joined(separator: " ")
    ViewThatFits(in: .horizontal) {
      line(text.when ?? "", isShort: false)
      line(text.when ?? "", isShort: true)
      line(short, isShort: true)
      line(short, isShort: true).minimumScaleFactor(0.7)
    }
    .font(.footnote)
  }

  private func line(_ hour: String, isShort: Bool) -> some View {
    HStack(spacing: 4) {
      if card.isToCheck { FaceWarningSign() }
      Text(verbatim: hour).fontWeight(.medium).monospacedDigit().widgetAccentable()
      if let exam = card.text.exam { FaceExamMark(word: isShort ? nil : exam) }
      if let others = card.text.others { Text(verbatim: others) }
    }
    .lineLimit(1)
    .foregroundStyle(Color(.secondary))
  }
}

/// "Examen" on a rose shape. With one colour for all the face, a word on a filled shape cannot be
/// read, so it has a line around it.
private struct FaceExamMark: View {
  /// Null: a sign, where the word has no place.
  let word: String?
  @Environment(\.widgetRenderingMode) private var mode
  @Environment(\.isLuminanceReduced) private var isDimmed

  var body: some View {
    let isFilled = mode == .fullColor && !isDimmed
    Group {
      if let word {
        Text(verbatim: word)
      } else {
        Image(systemName: "exclamationmark")
      }
    }
    .font(.caption2.weight(.semibold))
    .foregroundStyle(isFilled ? .black : Color(.exam))
    .padding(.horizontal, 5)
    .background {
      if isFilled {
        Capsule().fill(Color(.exam))
      } else {
        Capsule().strokeBorder(Color(.exam))
      }
    }
    .fixedSize()
  }
}

extension View {
  /// `ViewThatFits` does not count this view.
  @ViewBuilder
  fileprivate func anyWidth(_ isAny: Bool = true) -> some View {
    if isAny {
      frame(minWidth: 0, idealWidth: 0, maxWidth: .infinity, alignment: .leading)
    } else {
      self
    }
  }
}
