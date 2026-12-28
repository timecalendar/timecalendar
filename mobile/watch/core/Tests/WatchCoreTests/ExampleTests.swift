import Foundation
import Testing

@testable import WatchCore

@Suite struct ExampleTests {
  @Test func findsTheExamples() {
    #expect(Example.all.count >= 9)
  }

  @Test(arguments: Example.all)
  func theFace(_ example: Example) {
    for moment in example.face {
      let face = Face(at: instant(moment.at), example.document)
      let text = FaceText(face, example.words)
      let comment = Comment(rawValue: "\(moment.at): \(moment.why)")
      #expect(rule(face) == moment.rule, comment)
      #expect(rectangle(text, isOld: face.isOld, example.words) == moment.rectangle, comment)
      #expect(small(text) == moment.small, comment)
    }
  }

  @Test(arguments: Example.all)
  func theInstantsWhenTheFaceChanges(_ example: Example) {
    let start = instant(example.changesFrom)
    let entries = FaceTimeline(from: start, example.document).entries
    #expect(entries.map(\.date) == ([example.changesFrom] + example.changes).map(instant))
  }

  @Test(arguments: Example.all)
  func theList(_ example: Example) {
    for moment in example.list {
      let agenda = Agenda(at: instant(moment.at), example.document)
      let comment = Comment(rawValue: "\(moment.at): \(moment.why)")
      let days = agenda.days.map { ($0.name(example.words), $0.lines(example.words)) }
      #expect(Dictionary(uniqueKeysWithValues: days) == moment.days, comment)
      #expect(agenda.days == agenda.days.sorted { $0.day < $1.day }, comment)
      #expect(written(example.words.ending(agenda.ending)) == moment.ending, comment)
    }
  }

  /// The examples are written with usual spaces.
  private func written(_ text: String) -> String {
    text.replacingOccurrences(of: "\u{A0}", with: " ")
  }

  private func rule(_ face: Face) -> String {
    switch face.content {
    case .justStarted: "justStarted"
    case .nextToday: "nextToday"
    case .inProgress: "inProgress"
    case .nextDay: "nextDay"
    case .nothingAhead: "nothingAhead"
    }
  }

  private func rectangle(_ text: FaceText, isOld: Bool, _ words: WatchWords) -> String {
    [
      text.message.map(written), text.when, text.name, text.room, text.isExam ? words.exam : nil, text.others,
      isOld ? "old" : nil,
    ].compactMap { $0 }.joined(separator: " | ")
  }

  private func small(_ text: FaceText) -> String {
    let hour = [text.isEnd ? "ends" : nil, text.shortDay, text.hour]
      .compactMap { $0 }.joined(separator: " ")
    return [text.message.map(written), hour.isEmpty ? nil : hour, text.besideHour(isPrivate: false).first]
      .compactMap { $0 }.joined(separator: " | ")
  }
}

extension AgendaDay {
  fileprivate func name(_ words: WatchWords) -> String { words.name(of: day, distance) }

  fileprivate func lines(_ words: WatchWords) -> [String] {
    allDay.map { "\(words.allDay) | \(words.title($0.title))" }
      + rows.map { row in
        switch row {
        case .free(let from, let to): words.free(from: from, to: to)
        case .notCertain: words.openPhone
        case .event(let event, let isInProgress):
          [
            isInProgress ? words.now : nil, words.hours(event), words.title(event.title),
            words.room(event.location),
          ].compactMap { $0 }.joined(separator: " | ")
        }
      }
  }
}
