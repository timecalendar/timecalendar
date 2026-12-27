import Foundation
import Testing

@testable import WatchCore

@Suite struct AgendaLinesTests {
  private func lines(_ example: String, at moment: String, isLargestText: Bool = false)
    -> [String]
  {
    let example = Example.named(example)
    return lines(example.document, at: moment, isLargestText: isLargestText)
  }

  private func lines(_ document: WatchDocument, at moment: String, isLargestText: Bool = false)
    -> [String]
  {
    let words = WatchWords(document)
    let agenda = Agenda(at: instant(moment), document)
    let lines = agenda.lines(isLargestText: isLargestText)
    #expect(Set(lines.map(\.id)).count == lines.count)
    return lines.map { line in
      switch line.content {
      case .day: "# \(words.name(of: line.day, line.distance))"
      case .inProgress(let event): "in progress \(event.uid)"
      case .next(let event, let others, let hasDay):
        "next \(event.uid) +\(others)\(hasDay ? " with its day" : "")"
      case .later(let event): event.uid
      case .free(let from, let to): words.free(from: from, to: to)
      case .notCertain: "not certain"
      case .allDay(let event): "all day \(event.uid)"
      case .allDayBeforeNext(let events, let distance):
        "before next \(events.map(\.uid)), \(distance)"
      }
    } + [agenda.closing(words) ?? "-"]
  }

  private func document(
    events: [(String, String)] = [], allDay: [(String, String)] = [], exams: Set<String> = [],
    through: String = "2026-12-28T00:00:00+01:00", notCertain: [String] = []
  ) -> WatchDocument {
    WatchDocument(
      revision: 1, language: .french, timeZone: TimeZone(identifier: "Europe/Paris")!,
      state: .ready, through: instant(through), refreshedAt: nil,
      events: events.map { uid, start in
        WatchEvent(
          uid: uid, title: uid, location: nil, startsAt: instant(start),
          endsAt: instant(start) + 60 * 60, color: "#3F51B5", isExam: exams.contains(uid),
          teachers: [], tasksLeft: 0)
      },
      allDay: allDay.map { uid, day in
        AllDayEvent(
          uid: uid, title: uid, location: nil, firstDay: Day(day)!,
          dayAfterLast: Day(day)!.adding(1), color: "#3F51B5", isExam: exams.contains(uid),
          teachers: [], tasksLeft: 0)
      },
      notCertain: notCertain.map { Day($0)!..<Day($0)!.adding(1) })
  }

  @Test func aDayOfClasses() {
    #expect(
      lines("day-of-classes", at: "2026-12-14T09:00:00+01:00") == [
        "in progress algo", "next analyse +0", "1 h 45 de libre", "physique", "reseaux", "anglais",
        "# Demain", "sans-titre", "Rien d’autre jusqu’au 27\u{A0}déc.",
      ])
  }

  /// The screen keeps the name of a day at the top while its part goes by.
  @Test func eachPartIsOneDay() {
    let example = Example.named("day-of-classes")
    let parts = Agenda(at: instant("2026-12-14T09:00:00+01:00"), example.document).parts()
    #expect(parts.map { $0.first?.content == .day } == [false, true])
    #expect(parts.map(\.count) == [6, 2])
  }

  @Test func twoClassesThatBeginTogether() {
    #expect(
      lines("day-of-classes", at: "2026-12-14T13:00:00+01:00").prefix(3) == [
        "next physique +1", "reseaux", "anglais",
      ])
  }

  @Test func onlyTodayHasNoLineForItsName() {
    #expect(
      lines("day-of-classes", at: "2026-12-14T20:00:00+01:00") == [
        "# Demain", "next sans-titre +0", "Rien d’autre jusqu’au 27\u{A0}déc.",
      ])
  }

  @Test func aClassThatIsOverIsNeverShownInProgress() {
    let document = Example.named("day-of-classes").document!
    // The app opens 40 seconds after the end of the class of 08:00.
    let (minute, now) = (instant("2026-12-14T09:59:00+01:00"), instant("2026-12-14T10:00:40+01:00"))
    func first(_ moment: Date) -> AgendaLine.Content? {
      Agenda(at: moment, document).lines().first?.content
    }
    #expect(first(minute) == .inProgress(document.events[0]))
    #expect(
      first(Agenda.instant(asked: minute, now: now))
        == .next(document.events[1], others: 0, hasDay: false))
    // A dimmed screen that is drawn for later.
    #expect(Agenda.instant(asked: now, now: minute) == now)
  }

  @Test func aHolidayIsOneLineBeforeTheNextClass() {
    #expect(
      lines("holiday", at: "2026-12-20T10:00:00+01:00") == [
        "before next [\"vacances\"], today", "# Mardi 29 déc.",
        "next droit +0", "# Vendredi 1 janv.", "rentree", "Rien d’autre jusqu’au 1\u{A0}janv.",
      ])
  }

  /// Each on a line of its own, they push the next class off the first screen.
  @Test func allTheDaysBeforeTheNextClassAreOneLine() {
    let document = document(
      events: [("algo", "2026-12-14T08:00:00+01:00")],
      allDay: [
        ("birthday", "2026-12-12"), ("party", "2026-12-12"), ("exam", "2026-12-13"),
        ("monday", "2026-12-14"),
      ], exams: ["exam"])
    #expect(
      lines(document, at: "2026-12-12T10:00:00+01:00") == [
        "before next [\"exam\", \"birthday\", \"party\"], tomorrow", "# Lundi", "next algo +0",
        "all day monday", "Rien d’autre jusqu’au 27\u{A0}déc.",
      ])
  }

  @Test func duringAClassTheyComeAfterTheNextOne() {
    let document = document(
      events: [("sport", "2026-12-14T19:00:00+01:00"), ("algo", "2026-12-15T08:00:00+01:00")],
      allDay: [("birthday", "2026-12-14"), ("tuesday", "2026-12-15")])
    #expect(
      lines(document, at: "2026-12-14T19:30:00+01:00") == [
        "in progress sport", "# Demain", "next algo +0", "all day tuesday",
        "before next [\"birthday\"], today", "Rien d’autre jusqu’au 27\u{A0}déc.",
      ])
  }

  @Test func withoutAnyClassEachDayKeepsItsLines() {
    let document = document(allDay: [("one", "2026-12-14"), ("two", "2026-12-15")])
    #expect(
      lines(document, at: "2026-12-14T10:00:00+01:00") == [
        "all day one", "# Demain", "all day two", "Rien d’autre jusqu’au 27\u{A0}déc.",
      ])
  }

  /// "Nothing else until the 27th" would say that the 16th is free.
  @Test func aDayThatIsNotCertainIsNeverCalledFree() {
    let events = [("algo", "2026-12-17T08:00:00+01:00")]
    #expect(
      lines(document(events: events, notCertain: ["2026-12-16"]), at: "2026-12-14T10:00:00+01:00")
        == ["# Jeudi", "next algo +0", "Ouvrez TimeCalendar sur l’iPhone"])
    #expect(
      lines(document(events: events, notCertain: ["2026-12-20"]), at: "2026-12-14T10:00:00+01:00")
        == ["# Jeudi", "next algo +0", "# Dimanche", "not certain", "-"])
  }

  /// The sign above the list names the first day to check. A line would say it twice, and push the
  /// next class off the first screen. The sign does not say the rest.
  @Test func aDayThatTheSignNamesHasNoLine() {
    let events = [("sport", "2026-12-14T19:00:00+01:00"), ("algo", "2026-12-17T08:00:00+01:00")]
    let one = document(
      events: events, allDay: [("tuesday", "2026-12-15")], notCertain: ["2026-12-15"])
    #expect(
      lines(one, at: "2026-12-14T19:30:00+01:00", isLargestText: true).dropLast() == [
        "in progress sport", "next algo +0 with its day", "before next [\"tuesday\"], tomorrow",
      ])
    #expect(
      lines(one, at: "2026-12-14T20:30:00+01:00").dropLast() == [
        "before next [\"tuesday\"], tomorrow", "# Jeudi", "next algo +0",
      ])
    #expect(
      lines(
        document(events: events, notCertain: ["2026-12-15", "2026-12-16"]),
        at: "2026-12-14T20:30:00+01:00"
      ).dropLast() == ["# Mercredi", "not certain", "# Jeudi", "next algo +0"])
  }

  /// It could be the next one.
  @Test func theDayToCheckIsBeforeTheEndOfTheDayOfTheNextClass() {
    let events = [("algo", "2026-12-17T08:00:00+01:00"), ("maths", "2026-12-18T08:00:00+01:00")]
    func day(_ notCertain: String..., at moment: String = "2026-12-14T10:00:00+01:00") -> Day? {
      Agenda(at: instant(moment), document(events: events, notCertain: notCertain)).dayToCheck
    }
    #expect(day("2026-12-17") == Day("2026-12-17"))
    #expect(day("2026-12-16", "2026-12-17") == Day("2026-12-16"))
    #expect(day("2026-12-14") == Day("2026-12-14"))
    #expect(day("2026-12-18") == nil)
    #expect(day() == nil)
    // Without a next class, the list itself says it.
    #expect(day("2026-12-19", at: "2026-12-18T12:00:00+01:00") == nil)
  }

  /// Four classes together would push the next one off the first screen. The one that began last
  /// stays, as on the face.
  @Test func fewClassesInProgressAreAboveTheNextOne() {
    let document = document(events: [
      ("one", "2026-12-14T08:00:00+01:00"), ("two", "2026-12-14T08:10:00+01:00"),
      ("three", "2026-12-14T08:20:00+01:00"), ("next", "2026-12-14T08:50:00+01:00"),
      ("later", "2026-12-14T10:00:00+01:00"),
    ])
    let moment = "2026-12-14T08:30:00+01:00"
    #expect(
      lines(document, at: moment).dropLast() == [
        "in progress two", "in progress three", "next next +0", "in progress one", "later",
      ])
    #expect(
      lines(document, at: moment, isLargestText: true).dropLast() == [
        "in progress three", "next next +0", "in progress two", "in progress one", "later",
      ])
    // After the next one of another day, they would look like classes of that day.
    let tomorrow = self.document(events: [
      ("one", "2026-12-14T08:00:00+01:00"), ("two", "2026-12-14T08:10:00+01:00"),
      ("three", "2026-12-14T08:20:00+01:00"), ("next", "2026-12-15T08:00:00+01:00"),
    ])
    #expect(
      lines(tomorrow, at: moment).dropLast() == [
        "in progress one", "in progress two", "in progress three", "# Demain", "next next +0",
      ])
    #expect(
      lines(tomorrow, at: moment, isLargestText: true).dropLast() == [
        "in progress one", "in progress two", "in progress three", "next next +0 with its day",
      ])
    // Without a next one, nothing has to give its place.
    #expect(
      lines(self.document(events: [
        ("one", "2026-12-14T08:00:00+01:00"), ("two", "2026-12-14T08:10:00+01:00"),
        ("three", "2026-12-14T08:20:00+01:00"),
      ]), at: moment, isLargestText: true).dropLast() == [
        "in progress one", "in progress two", "in progress three",
      ])
  }

  @Test func withTheLargestTextTheNextClassHasNoLineOfFreeTimeAboveIt() {
    #expect(
      lines("day-of-classes", at: "2026-12-14T12:30:00+01:00", isLargestText: true).first
        == "next physique +1")
    let document = document(events: [
      ("algo", "2026-12-14T08:00:00+01:00"), ("maths", "2026-12-14T11:00:00+01:00"),
      ("sport", "2026-12-14T14:00:00+01:00"),
    ])
    let moment = "2026-12-14T08:30:00+01:00"
    #expect(
      lines(document, at: moment).dropLast() == [
        "in progress algo", "2 h de libre", "next maths +0", "2 h de libre", "sport",
      ])
    #expect(
      lines(document, at: moment, isLargestText: true).dropLast() == [
        "in progress algo", "next maths +0", "2 h de libre", "sport",
      ])
  }

  @Test func withTheLargestTextTheNextClassNamesItsDayWhenSomethingIsAboveIt() {
    let document = document(
      events: [("sport", "2026-12-14T19:00:00+01:00"), ("algo", "2026-12-15T08:00:00+01:00")],
      allDay: [("tuesday", "2026-12-15")])
    let during = "2026-12-14T19:30:00+01:00"
    #expect(
      lines(document, at: during, isLargestText: true).dropLast() == [
        "in progress sport", "next algo +0 with its day", "all day tuesday",
      ])
    // Its part is not the one of today.
    #expect(
      Agenda(at: instant(during), document).parts(isLargestText: true).map(\.count) == [1, 2])
    #expect(
      lines(document, at: "2026-12-14T20:30:00+01:00", isLargestText: true).dropLast() == [
        "# Demain", "next algo +0", "all day tuesday",
      ])
    #expect(
      lines("holiday", at: "2026-12-20T10:00:00+01:00", isLargestText: true).dropLast() == [
        "before next [\"vacances\"], today", "next droit +0 with its day", "# Vendredi 1 janv.",
        "rentree",
      ])
  }

  @Test func theEndOfTheData() {
    #expect(
      lines("cut-in-the-day", at: "2026-12-16T14:30:00+01:00") == [
        "in progress algo", "Ouvrez TimeCalendar sur l’iPhone",
      ])
    // The last day is covered only until 15:00, and has a class.
    #expect(
      lines("cut-in-the-day", at: "2026-12-14T14:30:00+01:00") == [
        "# Mercredi", "next algo +0", "Ouvrez TimeCalendar sur l’iPhone",
      ])
    #expect(
      lines("day-of-classes", at: "2026-12-15T10:00:00+01:00") == [
        "Aucun cours jusqu’au 27\u{A0}déc."
      ])
  }
}
