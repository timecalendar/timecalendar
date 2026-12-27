import Foundation

/// What the widget shows at one instant, in words and colours.
public struct FaceCard: Equatable, Sendable {
  /// Beside the sentence, when there is no class to show.
  public enum Sign: Equatable, Sendable { case noClass, openPhone, openApp, locked, needsUpdate }

  public let text: FaceText
  /// The class, to open it and for its colour.
  public private(set) var event: WatchEvent?
  /// How many others begin with it.
  public private(set) var others = 0
  /// Shows a warning sign: the data is old, or has hours that could not be read.
  public private(set) var isToCheck = false
  public private(set) var sign: Sign?
  /// What a press opens. When several classes begin together, it is the list, which has them all.
  public var link: FaceLink {
    guard let event, others == 0 else { return .list }
    return .event(event.uid)
  }
  /// From this instant, the card asks to come first in the Smart Stack.
  private(set) var risesAt: Date?

  public init(_ face: Face, _ words: WatchWords) {
    text = FaceText(face, words)
    isToCheck = face.isOld || face.hasHoursToCheck
    switch face.content {
    case .justStarted(let choice), .nextToday(let choice), .nextDay(let choice, _):
      (event, others) = (choice.event, choice.others)
      risesAt = choice.event.begins - 30 * 60
    case .inProgress(let choice):
      (event, others) = (choice.event, choice.others)
    case .nothingAhead(.noClass):
      sign = .noClass
    case .nothingAhead(.openPhone):
      sign = .openPhone
      // The sentence already asks for news.
      isToCheck = false
    }
  }

  private init(_ sign: Sign, _ message: String, short: String) {
    text = FaceText(message: message, short: short)
    self.sign = sign
  }

  static func locked(_ words: WatchWords) -> FaceCard {
    FaceCard(.locked, words.locked, short: words.shortLocked)
  }

  static func needsUpdate(_ words: WatchWords) -> FaceCard {
    FaceCard(.needsUpdate, words.needsUpdate, short: words.updateNeeded)
  }

  static func openApp(_ words: WatchWords) -> FaceCard {
    FaceCard(.openApp, words.openApp, short: words.openApp)
  }

  /// A made-up class, for the gallery of widgets.
  public static func sample(_ words: WatchWords) -> FaceCard {
    let monday = Day("2026-12-14")!.start(in: words.timeZone)
    let event = WatchEvent(
      uid: "sample", title: words.say("Algorithmique", "Algorithms"), location: "B204",
      startsAt: monday + 10 * 60 * 60, endsAt: monday + 12 * 60 * 60, color: "#3F51B5",
      isExam: false, teachers: [], tasksLeft: 0)
    let document = WatchDocument(
      revision: 0, language: words.language, timeZone: words.timeZone, state: .ready,
      through: monday + 24 * 60 * 60, refreshedAt: nil, events: [event], allDay: [], notCertain: [])
    return FaceCard(Face(at: monday, document), words)
  }
}

/// What the widget gives to the system: the cards to come, from the stored file.
public struct FaceCards: Equatable, Sendable {
  public struct Entry: Equatable, Sendable {
    public let date: Date
    public let card: FaceCard
    /// A class begins in less than 30 minutes.
    public let isSoon: Bool
  }

  public let entries: [Entry]
  public let askAgainAt: Date

  /// `watch` has the words of the watch, for what is said without a document.
  public init(from now: Date, _ content: DocumentFile.Content, _ watch: WatchWords) {
    let document: WatchDocument?
    switch content {
    case .document(let stored): document = stored
    case .nothing, .unreadable: document = nil
    case .locked, .readFailed:
      // The file may hold classes, and the next read can succeed.
      let card: FaceCard = content == .locked ? .locked(watch) : .openApp(watch)
      entries = [Entry(date: now, card: card, isSoon: false)]
      askAgainAt = now + 5 * 60
      return
    case .newerVersion:
      entries = [Entry(date: now, card: .needsUpdate(watch), isSoon: false)]
      askAgainAt = now + 24 * 60 * 60
      return
    }

    let words = document.map { WatchWords($0, uses12HourClock: watch.uses12HourClock) } ?? watch
    let timeline = FaceTimeline(from: now, document)
    var entries: [Entry] = []
    let ends = timeline.entries.dropFirst().map(\.date) + [timeline.endsAt ?? .distantFuture]
    for (entry, end) in zip(timeline.entries, ends) {
      let card = FaceCard(entry.face, words)
      let risesAt = card.risesAt ?? .distantFuture
      entries.append(Entry(date: entry.date, card: card, isSoon: risesAt <= entry.date))
      if entry.date < risesAt, risesAt < end {
        entries.append(Entry(date: risesAt, card: card, isSoon: true))
      }
    }
    // The system can be late. After the last change that it knows, the face would show a class of
    // the past as the next one.
    let longest = FaceTimeline.longest
    if timeline.endsAt != nil || entries.count > longest {
      let end = entries[longest - 1].date
      entries = Array(entries.prefix(longest - 1))
      entries.append(Entry(date: end, card: .openApp(words), isSoon: false))
    }
    self.entries = entries
    askAgainAt = FaceTimeline.askAgain(from: now, entries.map(\.date))
  }
}

/// What a press on the widget opens in the watch app.
public enum FaceLink: Equatable, Sendable {
  case event(String)
  case list

  private static let base = "timecalendar-watch://"

  public var url: URL {
    guard case .event(let uid) = self else { return URL(string: Self.base + "list")! }
    var parts = URLComponents(string: Self.base + "event")!
    parts.queryItems = [URLQueryItem(name: "uid", value: uid)]
    return parts.url!
  }

  /// Anything else opens the list.
  public init(_ url: URL) {
    let uid = URLComponents(url: url, resolvingAgainstBaseURL: false)?
      .queryItems?.first { $0.name == "uid" }?.value
    self = uid.map(FaceLink.event) ?? .list
  }
}
