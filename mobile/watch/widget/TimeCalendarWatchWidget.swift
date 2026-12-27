import SwiftUI
import WatchCore
import WidgetKit

struct FaceEntry: TimelineEntry {
  let date: Date
  let card: FaceCard
  /// The Smart Stack puts the card first before a class.
  var isSoon = false

  var relevance: TimelineEntryRelevance? { TimelineEntryRelevance(score: isSoon ? 1 : 0) }
}

struct FaceProvider: TimelineProvider {
  /// The words of the watch, for what is said without a document.
  static var words: WatchWords {
    WatchWords(
      Language(locale: Locale.preferredLanguages.first ?? "en"), .current,
      uses12HourClock: WatchWords.watchUses12HourClock)
  }

  private var content: DocumentFile.Content { DocumentFile.shared?.content ?? .nothing }

  func placeholder(in context: Context) -> FaceEntry {
    FaceEntry(date: Date(), card: .sample(Self.words))
  }

  func getSnapshot(in context: Context, completion: @escaping (FaceEntry) -> Void) {
    let now = Date()
    let card = FaceCards(from: now, content, Self.words).entries[0].card
    // The gallery shows what the widget is for, also before the first document.
    let showsSample = context.isPreview && card.event == nil
    completion(FaceEntry(date: now, card: showsSample ? .sample(Self.words) : card))
  }

  func getTimeline(in context: Context, completion: @escaping (Timeline<FaceEntry>) -> Void) {
    let content = content
    let cards = FaceCards(from: Date(), content, Self.words)
    if case .document(let document) = content {
      StepLog.widget.record("face prepared", revision: document.revision)
    }
    completion(
      Timeline(
        entries: cards.entries.map { FaceEntry(date: $0.date, card: $0.card, isSoon: $0.isSoon) },
        policy: .after(cards.askAgainAt)))
  }
}

@main
struct TimeCalendarWatchWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "TimeCalendarWatchWidget", provider: FaceProvider()) { entry in
      FaceView(card: entry.card)
    }
    .configurationDisplayName(Text(verbatim: FaceProvider.words.nextClass))
    .description(Text(verbatim: FaceProvider.words.aboutNextClass))
    .supportedFamilies([
      .accessoryRectangular, .accessoryCircular, .accessoryCorner, .accessoryInline,
    ])
  }
}

private struct FaceView: View {
  let card: FaceCard
  @Environment(\.widgetFamily) private var family

  var body: some View {
    switch family {
    case .accessoryCircular: CircularFace(card: card)
    case .accessoryCorner: CornerFace(card: card)
    case .accessoryInline: InlineFace(card: card)
    default: RectangularFace(card: card)
    }
  }
}
