import Foundation
import Testing

@testable import WatchCore

@Suite struct AgendaLinesTests {
  private func lines(_ example: String, at moment: String) -> [String] {
    let example = Example.named(example)
    return lines(example.document, at: moment)
  }

  private func lines(_ document: WatchDocument, at moment: String) -> [String] {
    let words = WatchWords(document)
    let agenda = Agenda(at: instant(moment), document)
    let lines = agenda.lines
    #expect(Set(lines.map(\.id)).count == lines.count)
    return lines.map { line in
      switch line.content {
      case .day: "# \(words.name(of: line.day, line.distance))"
      case .inProgress(let event): "in progress \(event.uid)"
      case .next(let event, let others): "next \(event.uid) +\(others)"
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
    let parts = Agenda(at: instant("2026-12-14T09:00:00+01:00"), example.document).parts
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
        == ["# Mercredi", "not certain", "# Jeudi", "next algo +0", "Ouvrez TimeCalendar sur l’iPhone"])
    #expect(
      lines(document(events: events, notCertain: ["2026-12-20"]), at: "2026-12-14T10:00:00+01:00")
        == ["# Jeudi", "next algo +0", "# Dimanche", "not certain", "-"])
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
