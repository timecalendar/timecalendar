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
  }

  @ViewBuilder
  private var root: some View {
    if let document = holding.document {
      let words = WatchWords(document, uses12HourClock: WatchWords.watchUses12HourClock)
      let agenda = Agenda(at: now, document)
      let notice = Notice(holding, at: now, words)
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
      MessageView(
        symbol: symbol(of: agenda.ending),
        message: words.ending(agenda.ending), notice: notice)
    } else {
      LineList(agenda: agenda, notice: notice, words: words, top: top)
    }
  }

  private func symbol(of ending: Ending) -> String {
    switch ending {
    case .noClass: "calendar"
    case .openPhone: "iphone"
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
      AllDayList(events: agenda.allDayBeforeNext, words: words)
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
    if holding.needsUpdate {
      return MessageView(symbol: "arrow.down.circle", message: words.needsUpdate)
    }
    return MessageView(symbol: "iphone", message: words.openPhone)
  }
}

/// A class that the iPhone removed while its details were open: back to the list.
private struct GoneView: View {
  @Binding var path: [Route]

  var body: some View {
    Color.clear.onAppear { path = [] }
  }
}

/// What the student must know of the data, above the next class.
struct Notice: Equatable {
  /// A few words, so that the next class stays on the first screen.
  let short: String
  let sentences: [String]

  init?(_ holding: DocumentKeeper.Holding, at now: Date, _ words: WatchWords) {
    var short: String?
    var sentences: [String] = []
    if let document = holding.document, document.isOld(at: now), let last = document.refreshedAt {
      short = words.updated(on: last)
      sentences.append(words.notUpdated(since: last))
    }
    if holding.needsUpdate {
      short = short ?? words.updateNeeded
      sentences.append(words.needsUpdate)
    }
    guard let short else { return nil }
    self.short = short
    self.sentences = sentences
  }
}

/// A sentence in the place of the list.
struct MessageView: View {
  let symbol: String
  let message: String
  var notice: Notice?

  var body: some View {
    ViewThatFits(in: .vertical) {
      VStack(spacing: 8) {
        Image(systemName: symbol)
          .font(.title2)
          .foregroundStyle(Color(.secondary))
          .accessibilityHidden(true)
        sentences
      }
      .frame(maxHeight: .infinity)
      sentences.frame(maxHeight: .infinity)
      ScrollView { sentences }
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
