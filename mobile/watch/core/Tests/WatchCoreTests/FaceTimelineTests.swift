import Foundation
import Testing

@testable import WatchCore

@Suite struct FaceTimelineTests {
  private let monday = instant("2026-12-14T00:00:00+01:00")

  private func event(_ uid: String, _ start: Date, minutes: Double, isExam: Bool = false)
    -> WatchEvent
  {
    WatchEvent(
      uid: uid, title: uid, location: uid, startsAt: start, endsAt: start + minutes * 60,
      color: "#3F51B5", isExam: isExam, teachers: [], tasksLeft: 0)
  }

  private func document(
    _ events: [WatchEvent], through: Date, refreshedAt: Date? = nil, zone: String = "Europe/Paris",
    notCertain: [Range<Day>] = []
  ) -> WatchDocument {
    WatchDocument(
      revision: 1, language: .french, timeZone: TimeZone(identifier: zone)!, state: .ready,
      through: through, refreshedAt: refreshedAt, events: events, allDay: [],
      notCertain: notCertain)
  }

  /// Its seconds do not count: it is over at the minute it begins, before the class.
  @Test func aDeadlineComesBeforeAClassThatEndsInTheSameMinute() throws {
    let nine = monday + 9 * 60 * 60
    let events = [
      event("class", nine + 1, minutes: 0.25), event("deadline", nine + 50, minutes: 0),
    ]
    #expect(Choice(firstToBeginOf: events)?.event.uid == "deadline")
  }

  /// Everything here falls on a half minute, so reading the face at each of them misses nothing.
  @Test(arguments: 0..<200)
  func theFaceChangesOnlyAtTheInstantsOfTheList(_ seed: Int) {
    var random = SeededNumbers(seed: UInt64(seed))
    let zones = ["Europe/Paris", "America/Santiago", "Asia/Kolkata", "Pacific/Kiritimati"]
    let zone = zones.randomElement(using: &random)!
    // A day before the clocks change in Paris, or in Santiago.
    let start = instant(["2027-03-27T00:00:00Z", "2027-09-04T12:00:00Z"].randomElement(using: &random)!)
    let minutes = 3 * 24 * 60
    func moment() -> Date { start + Double(Int.random(in: 0..<(minutes * 2), using: &random)) * 30 }

    let events = (0..<Int.random(in: 0...12, using: &random)).map { index in
      // On a quarter of an hour, so that some begin together, also with 30 seconds between them.
      event(
        "\(index)",
        start + Double(Int.random(in: 0..<(minutes / 15), using: &random)) * 15 * 60
          + [0, 0, 30].randomElement(using: &random)!,
        minutes: Double([0, 5, 10, 15, 60, 90, 240, 1435].randomElement(using: &random)!),
        isExam: Int.random(in: 0..<5, using: &random) == 0)
    }
    let badDay = Day(moment(), in: TimeZone(identifier: zone)!)
    let document = document(
      events, through: moment(), refreshedAt: moment() - 72 * 60 * 60, zone: zone,
      notCertain: Bool.random(using: &random) ? [badDay..<badDay.adding(1)] : [])

    let entries = FaceTimeline(from: start, document).entries
    #expect(entries.count < FaceTimeline.longest)

    var current = 0
    for halfMinute in 0...((minutes + 24 * 60) * 2) {
      let now = start + Double(halfMinute) * 30
      if current + 1 < entries.count, entries[current + 1].date <= now { current += 1 }
      let face = Face(at: now, document)
      guard face == entries[current].face else {
        Issue.record("\(now): the list does not have this change")
        return
      }
    }
    #expect(current == entries.count - 1)
    #expect(zip(entries, entries.dropFirst()).allSatisfy { $0.date < $1.date })
    #expect(zip(entries, entries.dropFirst()).allSatisfy { $0.face != $1.face })
  }

  @Test func givesTheFirst60AndAsksAgainAtHalfOfThem() {
    // A class each hour: each one is announced, begins, and leaves after ten minutes.
    let events = (0..<100).map { event("\($0)", monday + Double($0) * 3600, minutes: 50) }
    let timeline = FaceTimeline(from: monday, document(events, through: monday + 14 * 86_400))
    #expect(timeline.entries.count == 60)
    #expect(timeline.askAgainAt == timeline.entries[30].date)
    #expect(timeline.askAgainAt < monday + 86_400)
  }

  @Test func asksAgainAfterADayAtTheLatest() {
    let later = event("later", monday + 5 * 86_400, minutes: 60)
    #expect(
      FaceTimeline(from: monday, document([later], through: monday + 14 * 86_400)).askAgainAt
        == monday + 86_400)
    #expect(FaceTimeline(from: monday, nil).askAgainAt == monday + 86_400)
  }

  @Test func withoutADocumentItSaysToOpenTheIPhone() {
    let timeline = FaceTimeline(from: monday, nil)
    #expect(timeline.entries.map(\.face.content) == [.nothingAhead(.openPhone(.nothingReceived))])
    #expect(!timeline.entries[0].face.isOld)
  }

  /// An exam at 08:00:00 and a class at 08:00:30 are one choice, for the same ten minutes.
  @Test(arguments: [(0.0, 30.0), (30.0, 0.0)])
  func theSecondsOfTheHoursChangeNothing(_ examSeconds: Double, _ classSeconds: Double) {
    let eight = monday + 8 * 3600
    let document = document(
      [
        event("exam", eight + examSeconds, minutes: 60, isExam: true),
        event("class", eight + classSeconds, minutes: 60),
        event("next", eight + 2 * 3600, minutes: 60),
      ], through: monday + 14 * 86_400)
    for second in stride(from: -60.0, to: 700, by: 5) {
      let content = Face(at: eight + second, document).content
      let choice: Choice
      switch content {
      case .nextToday(let next) where second < 0 || second >= 600: choice = next
      case .justStarted(let started) where (0..<600).contains(second): choice = started
      default:
        Issue.record("\(second) seconds: \(content)")
        return
      }
      #expect(choice.event.uid == (second < 600 ? "exam" : "next"), "\(second) seconds")
      #expect(choice.others == (second < 600 ? 1 : 0), "\(second) seconds")
    }
    let entries = FaceTimeline(from: monday + 7.5 * 3600, document).entries
    #expect(entries.prefix(3).map(\.date) == [monday + 7.5 * 3600, eight, eight + 600])
  }

  /// Its hour is 11:00 on the face, so it leaves at 11:00:00 and is never in progress.
  @Test func anEventThatEndsWhenItBeginsIsNeverInProgress() {
    let eleven = monday + 11 * 3600
    let document = document(
      [event("oral", eleven + 30, minutes: 0), event("next", eleven + 7200, minutes: 60)],
      through: monday + 14 * 86_400)
    let entries = FaceTimeline(from: monday, document).entries.prefix(3)
    #expect(entries.map(\.date) == [monday, eleven, eleven + 7200])
    #expect(Agenda(at: eleven - 1, document).days[0].rows.count == 3)
    #expect(Agenda(at: eleven, document).days[0].rows.count == 1)
  }

  @Test func noClassIsSaidUntilTheFirstDayThatIsNotCertain() {
    let first = Day("2026-12-16")!
    let document = document(
      [], through: monday + 14 * 86_400, notCertain: [first..<first.adding(2)])
    func content(_ days: Double) -> Face.Content { Face(at: monday + days * 86_400, document).content }
    #expect(content(0) == .nothingAhead(.noClass(through: Day("2026-12-15")!)))
    #expect(content(2) == .nothingAhead(.openPhone(.notCertain)))
    #expect(content(3) == .nothingAhead(.openPhone(.notCertain)))
    #expect(content(4) == .nothingAhead(.noClass(through: Day("2026-12-27")!)))
  }

  /// 07:00:20 to 08:00:01 is not an hour, though 08:00:59 would be.
  @Test func aFreePeriodCountsFromTheMinuteOfTheStart() {
    let eight = monday + 8 * 3600
    func rows(_ end: Double) -> [AgendaRow] {
      let events = [
        event("before", eight - 7200, minutes: 60 + end / 60),
        event("class", eight + 1, minutes: 60), event("exam", eight + 59, minutes: 60, isExam: true),
      ]
      return Agenda(at: monday, document(events, through: monday + 86_400)).days[0].rows
    }
    #expect(rows(20).count == 3)
    #expect(rows(0).count == 4)
    #expect(rows(0)[1] == .free(from: eight - 3600, to: eight))
  }

  /// The order of the document must not decide.
  @Test func theFaceNeverHesitatesBetweenTwins() {
    let twins = ["b", "a", "c"].map { event($0, monday + 3600, minutes: 60) }
    for events in [twins, twins.reversed()] {
      guard
        case .nextToday(let choice) = Face(
          at: monday, document(events, through: monday + 86_400)).content
      else {
        Issue.record("Not the next one")
        return
      }
      #expect(choice.event.uid == "a")
      #expect(choice.others == 2)
    }
  }
}

/// The same numbers at each run, so that a failure can be played again.
struct SeededNumbers: RandomNumberGenerator {
  private var state: UInt64
  init(seed: UInt64) { state = seed }

  /// SplitMix64
  mutating func next() -> UInt64 {
    state &+= 0x9E37_79B9_7F4A_7C15
    var mixed = state
    mixed = (mixed ^ (mixed >> 30)) &* 0xBF58_476D_1CE4_E5B9
    mixed = (mixed ^ (mixed >> 27)) &* 0x94D0_49BB_1331_11EB
    return mixed ^ (mixed >> 31)
  }
}
