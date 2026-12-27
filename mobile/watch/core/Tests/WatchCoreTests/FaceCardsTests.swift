import Foundation
import Testing

@testable import WatchCore

@Suite struct FaceCardsTests {
  private let watch = WatchWords(.french, TimeZone(identifier: "Europe/Paris")!)
  private let monday = instant("2026-12-14T00:00:00+01:00")

  private func event(
    _ uid: String, _ start: Date, minutes: Double, room: String = "B204"
  ) -> WatchEvent {
    WatchEvent(
      uid: uid, title: uid, location: room, startsAt: start, endsAt: start + minutes * 60,
      color: "#3F51B5", isExam: false, teachers: [], tasksLeft: 0)
  }

  private func document(_ events: [WatchEvent], days: Double = 14) -> WatchDocument {
    WatchDocument(
      revision: 1, language: .french, timeZone: watch.timeZone, state: .ready,
      through: monday + days * 86_400, refreshedAt: monday, events: events, allDay: [],
      notCertain: [])
  }

  /// What the watch shows at this instant, from the cards that the system holds.
  private func shown(_ cards: FaceCards, at now: Date) -> FaceCards.Entry {
    cards.entries.last { $0.date <= now }!
  }

  /// The iPhone stays at home: the stored file never changes, and the system asks when it is told to.
  @Test func twoWeeksFromOneFile() {
    let example = Example.named("day-of-classes")
    var now = instant("2026-12-14T07:00:00+01:00")
    let end = instant("2026-12-29T07:00:00+01:00")
    var cards = FaceCards(from: now, .document(example.document), watch)
    while now < end {
      if now >= cards.askAgainAt { cards = FaceCards(from: now, .document(example.document), watch) }
      let card = shown(cards, at: now).card
      #expect(card == FaceCard(Face(at: now, example.document), example.words), "\(now)")
      now += 60
    }
  }

  /// The system never asks again. What is shown is still true, or says to open the app.
  @Test func aClassOfThePastIsNeverTheNextOne() {
    let events = (0..<100).map { event("\($0)", monday + Double($0) * 3600, minutes: 50) }
    let document = document(events)
    let cards = FaceCards(from: monday, .document(document), watch)
    let last = cards.entries.last!
    #expect(last.card.sign == .openApp)
    #expect(last.card.text.message == "Ouvrez TimeCalendar")

    for minute in 0..<(6 * 24 * 60) {
      let now = monday + Double(minute) * 60
      let card = shown(cards, at: now).card
      if now < last.date {
        #expect(card == FaceCard(Face(at: now, document), watch), "\(now)")
      } else {
        #expect(card.event == nil, "\(now)")
      }
    }
  }

  @Test func aShortTimetableNeedsNoLastSentence() {
    let cards = FaceCards(from: monday, .document(document([event("a", monday + 36_000, minutes: 60)])), watch)
    #expect(cards.entries.last?.card.sign == .openPhone)
  }

  @Test func theCardRisesHalfAnHourBeforeAClass() {
    let ten = monday + 36_000
    let cards = FaceCards(
      from: monday, .document(document([event("a", ten, minutes: 60)])), watch)
    let half = cards.entries.filter { $0.date <= ten + 600 }.map { ($0.date, $0.isSoon) }
    #expect(half.map(\.0) == [monday, ten - 1800, ten, ten + 600])
    #expect(half.map(\.1) == [false, true, true, false])

    let late = FaceCards(
      from: ten - 60, .document(document([event("a", ten, minutes: 60)])), watch)
    #expect(late.entries[0].isSoon)
    #expect(late.entries[1].date == ten)
  }

  @Test func withoutADocument() {
    func first(_ content: DocumentFile.Content) -> FaceCard {
      FaceCards(from: monday, content, watch).entries[0].card
    }
    #expect(first(.nothing).text.message == "Ouvrez TimeCalendar sur l’iPhone")
    #expect(first(.unreadable).sign == .openPhone)
    #expect(first(.newerVersion(revision: 2)).text.message == "Mettez à jour TimeCalendar sur la montre")
    // Never that the timetable is missing.
    #expect(first(.locked).text.message == "Montre verrouillée")
    #expect(first(.locked).text.shortMessage == "Verrouillée")
    #expect(first(.readFailed).text.message == "Ouvrez TimeCalendar")
    for content in [DocumentFile.Content.locked, .readFailed] {
      #expect(FaceCards(from: monday, content, watch).askAgainAt == monday + 300)
    }
  }

  /// "No class" can be wrong when the news are old. "Open the iPhone" already asks for them.
  @Test func theSignOfOldDataIsWhereItMatters() {
    let document = document([event("a", monday + 36_000, minutes: 60)])
    func card(day: Double) -> FaceCard {
      FaceCard(Face(at: monday + day * 86_400, document), watch)
    }
    #expect(card(day: 2).sign == .noClass)
    #expect(!card(day: 2).isToCheck)
    #expect(card(day: 4).sign == .noClass)
    #expect(card(day: 4).isToCheck)
    #expect(card(day: 20).sign == .openPhone)
    #expect(!card(day: 20).isToCheck)
  }

  /// An exam with wrong hours is on Tuesday: it could be before the class that the face shows.
  @Test func theSignOfHoursThatCouldNotBeRead() {
    let example = Example.named("bad-hours")
    func card(_ moment: String) -> FaceCard {
      FaceCard(Face(at: instant(moment), example.document), example.words)
    }
    let monday = card("2026-12-14T11:30:00+01:00")
    #expect(monday.event?.uid == "analyse")
    #expect(!monday.isToCheck)
    // The last class of Monday: Tuesday is not what the face shows.
    #expect(!card("2026-12-14T12:30:00+01:00").isToCheck)

    let evening = card("2026-12-14T18:00:00+01:00")
    #expect(evening.event?.uid == "droit")
    #expect(evening.isToCheck)
    #expect(evening.text.spoken.hasSuffix(", Horaires à vérifier"))
    // The last class of Tuesday: the exam could still come.
    #expect(card("2026-12-15T14:30:00+01:00").isToCheck)
    #expect(!card("2026-12-15T18:00:00+01:00").isToCheck)
  }

  /// The hour alone would be the one of today, and the one when the class begins.
  @Test func theSmallShapesSayWhatTheHourIs() {
    let document = document([event("a", monday + 36_000, minutes: 60), event("b", monday + 9 * 86_400, minutes: 60)])
    func notes(_ now: Date) -> [String] { FaceText(Face(at: now, document), watch).notes }
    #expect(notes(monday) == [])
    #expect(notes(monday + 36_000 + 660) == ["Fin"])
    #expect(notes(monday + 86_400) == ["Mer. 23 déc.", "23 déc."])
    #expect(notes(monday + 5 * 86_400) == ["Mer."])
  }

  @Test(arguments: [
    (
      "Amphi 2, Bâtiment Portalis, Campus Sud",
      [
        "Amphi 2, Bâtiment Portalis, Campus…", "Amphi 2, Bâtiment Portalis…", "Amphi 2, Bâtiment…",
        "Amphi 2…",
      ]
    ),
    // One word without a digit says nothing.
    ("Bâtiment Portalis", []),
    ("Amphi - Portalis", []),
    ("B204", []),
    ("Grand Amphi Portalis", ["Grand Amphi…"]),
    // Nor does a small word at the end.
    ("Salle de conférences", []),
    ("Salle n° 3", []),
    ("Salle des Actes Portalis", ["Salle des Actes…"]),
    ("Salle a Portalis", []),
    // One capital is the name of the room.
    ("Amphi A, Bâtiment Portalis", ["Amphi A, Bâtiment…", "Amphi A…"]),
    ("A Portalis", []),
    ("B204 Portalis", ["B204…"]),
    // No separator before the "…".
    ("Amphi 2 - Bâtiment A", ["Amphi 2 - Bâtiment…", "Amphi 2…"]),
    ("Amphi 2 (Portalis)", ["Amphi 2…"]),
    ("Amphi (2) / Portalis", ["Amphi (2)…"]),
    ("A101,A102;A103", ["A101,A102…", "A101…"]),
  ])
  func aRoomIsCutBetweenTwoWords(_ room: String, _ cuts: [String]) {
    let event = event("a", monday + 36_000, minutes: 60, room: room)
    let text = FaceText(Face(at: monday, document([event])), watch)
    #expect(text.besideHour(isPrivate: false) == [room] + cuts)
  }

  @Test func aLongListOfRoomsHasFewBeginnings() {
    let rooms = (100..<200).map { "A\($0)" }.joined(separator: ", ")
    let event = event("a", monday + 36_000, minutes: 60, room: rooms)
    let cuts = FaceText(Face(at: monday, document([event])), watch).roomCuts
    #expect(cuts.first == "A100, A101, A102, A103, A104, A105…")
    #expect(cuts.last == "A100…")
  }

  /// The beginning of "2 cours" would be the room of nobody.
  @Test func theNumberOfClassesIsNeverCut() {
    let ten = monday + 36_000
    let text = FaceText(
      Face(at: monday, document([event("a", ten, minutes: 60), event("b", ten, minutes: 60)])), watch)
    #expect(text.besideHour(isPrivate: false) == ["2 cours"])
  }

  /// Each class is announced, asks to come first, begins, and leaves after ten minutes.
  @Test(arguments: [15, 20, 100])
  func theSystemNeverGetsMoreThan60Entries(_ count: Int) {
    let events = (0..<count).map { event("\($0)", monday + Double($0 + 1) * 3600, minutes: 50) }
    let document = document(events)
    let cards = FaceCards(from: monday, .document(document), watch)
    let dates = cards.entries.map(\.date)
    #expect(zip(dates, dates.dropFirst()).allSatisfy { $0 < $1 })
    #expect(cards.askAgainAt == dates[dates.count / 2])
    guard count > 15 else {
      #expect(cards.entries.count < 60)
      #expect(cards.entries.last?.card.sign == .openPhone)
      return
    }
    #expect(cards.entries.count == 60)
    #expect(cards.entries.last?.card.sign == .openApp)
    // The first change left out: the 20th class begins.
    #expect(dates.last == monday + 20 * 3600)
  }

  /// 9:00 in the morning and 9:00 in the evening are two classes.
  @Test(arguments: [
    (6 * 60 + 59, "AM", false), (7 * 60, "AM", true), (18 * 60 + 59, "PM", true),
    (19 * 60, "PM", false),
  ])
  func theHalfOfTheDayLeavesOnlyAClearHour(_ minute: Int, _ half: String, _ isClear: Bool) {
    let words = WatchWords(.english, watch.timeZone, uses12HourClock: true)
    let events = [event("a", monday + Double(minute) * 60, minutes: 60)]
    func above(_ now: Date, _ events: [WatchEvent]) -> [String?] {
      FaceText(Face(at: now, document(events)), words).aboveHour
    }
    #expect(above(monday, events) == (isClear ? [half, nil] : [half]))
    #expect(above(monday - 3600, events) == (isClear ? ["Mon"] : []))
    // "2 classes" has a sign that fits beside "PM".
    let two = events + [event("b", events[0].startsAt, minutes: 60)]
    #expect(above(monday, two) == [half])
    #expect(FaceText(Face(at: monday - 3600, document(events)), watch).aboveHour == ["Lun."])
  }

  @Test func severalClassesOpenTheList() {
    let ten = monday + 36_000
    func link(_ events: [WatchEvent]) -> FaceLink {
      FaceCard(Face(at: monday, document(events)), watch).link
    }
    #expect(link([event("a", ten, minutes: 60)]) == .event("a"))
    #expect(link([event("a", ten, minutes: 60), event("b", ten, minutes: 60)]) == .list)
    #expect(link([]) == .list)
  }

  @Test func aLockedWatchSaysWhatStaysVisible() {
    let ten = monday + 36_000
    let exam = WatchEvent(
      uid: "exam", title: "Secret", location: "B204", startsAt: ten, endsAt: ten + 3600,
      color: "#3F51B5", isExam: true, teachers: [], tasksLeft: 0)
    let text = FaceText(Face(at: monday, document([exam, event("b", ten, minutes: 60)])), watch)
    #expect(text.spokenInPrivate == "à 10:00, Examen, 1 autre cours")
    #expect(text.besideHour(isPrivate: true) == ["2 cours"])
    let alone = FaceText(Face(at: monday, document([exam])), watch)
    #expect(alone.besideHour(isPrivate: true) == [])
  }

  @Test func aLockedWatchDoesNotSayTheNameNorTheRoom() {
    let text = FaceText(Face(at: monday, document([event("Secret", monday + 36_000, minutes: 60)])), watch)
    #expect(text.spoken == "Secret, B204, à 10:00")
    #expect(text.spokenInPrivate == "à 10:00")
  }

  @Test func theHalfOfTheDayIsApart() {
    let words = WatchWords(.english, watch.timeZone, uses12HourClock: true)
    let text = FaceText(Face(at: monday, document([event("a", monday + 50_400, minutes: 60)])), words)
    #expect(text.hourParts?.digits == "2:00")
    #expect(text.hourParts?.half == "PM")
    #expect(FaceCard.sample(watch).text.hourParts?.half == nil)
    // A class in progress ends in the same half, or soon after.
    let inProgress = FaceText(
      Face(at: monday + 52_000, document([event("a", monday + 50_400, minutes: 60)])), words)
    #expect(inProgress.hour == "3:00")
    #expect(inProgress.spoken == "a, B204, until 3:00 PM")
  }

  @Test(arguments: ["algo", "a b&uid=c/é#?+%", ""])
  func aPressOpensTheClass(_ uid: String) {
    #expect(FaceLink(FaceLink.event(uid).url) == .event(uid))
    #expect(FaceLink(FaceLink.list.url) == .list)
  }
}
