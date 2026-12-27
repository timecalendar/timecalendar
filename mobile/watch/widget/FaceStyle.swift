import SwiftUI
import WatchCore
import WidgetKit

/// Beside the hour: no news from the school for three days, or hours that could not be read.
struct FaceWarningSign: View {
  static let symbol = "exclamationmark.triangle.fill"

  var body: some View {
    Image(systemName: Self.symbol)
      .imageScale(.small)
      .foregroundStyle(Color(.warning))
  }
}

extension FaceCard.Sign {
  var symbol: String {
    switch self {
    case .noClass: "calendar"
    case .openPhone: "iphone"
    case .openApp: "applewatch"
    case .locked: "lock.fill"
    case .needsUpdate: "arrow.down.circle"
    }
  }
}

extension View {
  /// One sentence for VoiceOver, and what a press opens. Without `opens`, it is the list.
  func faceStyle(_ card: FaceCard, opens event: WatchEvent?) -> some View {
    modifier(FaceStyle(card: card, event: event))
  }
}

private struct FaceStyle: ViewModifier {
  let card: FaceCard
  let event: WatchEvent?
  @Environment(\.redactionReasons) private var redaction

  func body(content: Content) -> some View {
    let isPrivate = redaction.contains(.privacy)
    content
      .accessibilityElement(children: .ignore)
      .accessibilityLabel(
        Text(verbatim: isPrivate ? card.text.spokenInPrivate : card.text.spoken))
      .widgetURL((event.map { FaceLink.event($0.uid) } ?? .list).url)
  }
}
