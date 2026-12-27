import SwiftUI
import WatchCore

/// What can be opened from the list.
enum Route: Hashable {
  case event(String)
  case allDayEvent(String)
  /// The events of the days before the next class.
  case allDayBeforeNext
  case notice
}

/// The one screen of the app: the list, or a sentence when there is nothing to list.
struct TimetableScreen: View {
  let holding: DocumentKeeper.Holding
  let now: Date
  /// The wrist is down.
  let isDimmed: Bool
  @State private var path: [Route]
  private let top: AgendaLine.ID?

  init(
    holding: DocumentKeeper.Holding, now: Date, isDimmed: Bool, path: [Route] = [],
    top: AgendaLine.ID? = nil
  ) {
    self.holding = holding
    self.now = now
    self.isDimmed = isDimmed
    _path = State(initialValue: path)
    self.top = top
  }

  var body: some View {
    NavigationStack(path: $path) {
      root
    }
    .environment(\.cardsAreBlack, isDimmed)
    .environment(\.cardsAreOld, holding.document?.isOld(at: now) ?? false)
  }

  @ViewBuilder
  private var root: some View {
    if let document = holding.document {
      let words = WatchWords(document, uses12HourClock: WatchWords.watchUses12HourClock)
      let agenda = Agenda(at: now, document)
      let notice = Notice(holding, agenda, at: now, words)
      content(agenda, notice, words)
        .navigationDestination(for: Route.self) { route in
          destination(route, document, agenda, notice, words)
        }
    } else {
      messageWithoutDocument
    }
  }

  @ViewBuilder
  private func content(_ agenda: Agenda, _ notice: Notice?, _ words: WatchWords) -> some View {
    if agenda.days.isEmpty {
      let sign = sign(of: agenda)
      MessageView(
        symbol: sign.symbol, color: sign.color,
        message: words.ending(agenda.ending, isOld: agenda.isOld), notice: notice)
    } else {
      LineList(agenda: agenda, notice: notice, words: words, top: top)
    }
  }

  private func sign(of agenda: Agenda) -> (symbol: String, color: RGB) {
    switch agenda.ending {
    case .noClass where agenda.isOld: ("exclamationmark.triangle.fill", .warning)
    case .noClass: ("calendar", .secondary)
    case .openPhone: ("iphone", .secondary)
    }
  }

  @ViewBuilder
  private func destination(
    _ route: Route, _ document: WatchDocument, _ agenda: Agenda, _ notice: Notice?,
    _ words: WatchWords
  ) -> some View {
    switch route {
    case .event(let uid):
      if let event = document.events.first(where: { $0.uid == uid }) {
        DetailsView(details: Details(event, document, words), words: words)
      } else {
        GoneView(path: $path)
      }
    case .allDayEvent(let uid):
      if let event = document.allDay.first(where: { $0.uid == uid }) {
        DetailsView(details: Details(event, words), words: words)
      } else {
        GoneView(path: $path)
      }
    case .allDayBeforeNext:
      if agenda.allDayBeforeNext.isEmpty {
        GoneView(path: $path)
      } else {
        AllDayList(events: agenda.allDayBeforeNext, words: words)
      }
    case .notice:
      if let notice {
        MessageView(symbol: "iphone", message: words.openPhone, notice: notice)
      } else {
        GoneView(path: $path)
      }
    }
  }

  private var messageWithoutDocument: MessageView {
    let language = Language(locale: Locale.preferredLanguages.first ?? "en")
    let words = WatchWords(language, .current)
    if holding.isLocked { return MessageView(symbol: "lock.fill", message: words.locked) }
    if holding.hasReadFailed {
      return MessageView(symbol: "arrow.clockwise", message: words.openAgain)
    }
    if holding.needsUpdate {
      return MessageView(symbol: "arrow.down.circle", message: words.needsUpdate)
    }
    return MessageView(symbol: "iphone", message: words.openPhone)
  }
}

/// What was open is not in the timetable any more: back to the list.
private struct GoneView: View {
  @Binding var path: [Route]

  var body: some View {
    Color.clear.onAppear { path = [] }
  }
}

/// A sentence in the place of the list.
struct MessageView: View {
  let symbol: String
  var color = RGB.secondary
  let message: String
  var notice: Notice?

  var body: some View {
    ViewThatFits(in: .vertical) {
      signAndSentences.frame(maxHeight: .infinity)
      if color == .warning {
        // It is a part of the message, so it stays with the largest text too.
        ScrollView { signAndSentences }
      } else {
        sentences.frame(maxHeight: .infinity)
        ScrollView { sentences }
      }
    }
  }

  private var signAndSentences: some View {
    VStack(spacing: 8) {
      Image(systemName: symbol)
        .font(.title2)
        .foregroundStyle(Color(color))
        .accessibilityHidden(true)
      sentences
    }
  }

  private var sentences: some View {
    VStack(spacing: 8) {
      Text(verbatim: message)
        .font(.headline)
      ForEach(notice?.sentences ?? [], id: \.self) { sentence in
        Text(verbatim: sentence)
          .font(.footnote)
          .foregroundStyle(Color(.secondary))
      }
    }
    .multilineTextAlignment(.center)
    .frame(maxWidth: .infinity)
    .padding(.horizontal, 4)
  }
}
