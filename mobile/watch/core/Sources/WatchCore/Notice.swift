import Foundation

/// What the student must know of the data before the next class.
public struct Notice: Equatable, Sendable {
  /// A few words, so that the next class stays on the first screen. Old data goes first.
  public let short: String
  /// Everything there is to know, with what to do.
  public let sentences: [String]
  /// The same for VoiceOver, on the sign or the line that opens them.
  public var spoken: String { sentences.joined(separator: " ") }

  /// Null when there is nothing to say.
  public init?(
    _ holding: DocumentKeeper.Holding, _ agenda: Agenda, at now: Date, _ words: WatchWords
  ) {
    var notices: [(short: String, sentence: String)] = []
    if agenda.isOld, let last = holding.document?.refreshedAt {
      notices.append((words.age(since: last, at: now), words.notUpdated(since: last)))
    }
    if let day = agenda.dayToCheck {
      notices.append((words.hoursToCheck, words.hoursNotRead(on: day)))
    }
    if holding.needsUpdate {
      notices.append((words.updateNeeded, words.needsUpdate))
    }
    guard let first = notices.first else { return nil }
    short = first.short
    sentences = notices.map(\.sentence)
  }
}
