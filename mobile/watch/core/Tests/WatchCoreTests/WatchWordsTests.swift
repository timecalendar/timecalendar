import Foundation
import Testing

@testable import WatchCore

@Suite struct WatchWordsTests {
  private let paris = TimeZone(identifier: "Europe/Paris")!
  private var french: WatchWords { WatchWords(.french, paris) }
  private var english: WatchWords { WatchWords(.english, paris) }

  @Test func theLanguageIsTheOneOfTheIPhone() {
    #expect(Language(locale: "fr") == .french)
    #expect(Language(locale: "fr-CA") == .french)
    #expect(Language(locale: "en") == .english)
    #expect(Language(locale: "de") == .english)
  }

  @Test func hours() {
    let twelve = WatchWords(.english, paris, uses12HourClock: true)
    let expected = [
      ("2026-12-14T00:05:00+01:00", "00:05", "12:05 AM"),
      ("2026-12-14T08:00:00+01:00", "08:00", "8:00 AM"),
      ("2026-12-14T12:00:00+01:00", "12:00", "12:00 PM"),
      ("2026-07-14T23:59:59+02:00", "23:59", "11:59 PM"),
    ]
    for (text, on24, on12) in expected {
      #expect(french.hour(instant(text)) == on24)
      #expect(english.hour(instant(text)) == on24)
      #expect(twelve.hour(instant(text)) == on12)
    }
  }

  @Test func sevenDaysAndTwelveMonths() {
    let sunday = Day("2026-12-13")!
    let week = (0..<7).map { sunday.adding($0) }
    #expect(
      week.map { french.name(of: $0, .thisWeek) }
        == ["Dimanche", "Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi"])
    #expect(
      week.map { english.shortName(of: $0, .tomorrow) }
        == ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"])
    let months = (1...12).map { Day("2026-\($0 < 10 ? "0" : "")\($0)-01")! }
    #expect(
      months.map(french.date) == [
        "1 janv.", "1 févr.", "1 mars", "1 avr.", "1 mai", "1 juin", "1 juil.", "1 août",
        "1 sept.", "1 oct.", "1 nov.", "1 déc.",
      ])
    #expect(english.date(months[4]) == "1 May")
  }

  @Test func oneAndSeveral() {
    #expect([1, 2].map(french.tasks) == ["1 tâche", "2 tâches"])
    #expect([1, 2].map(english.tasks) == ["1 task", "2 tasks"])
    #expect([1, 2].map(french.others) == ["+1 autre cours", "+2 autres cours"])
    #expect([1, 2].map(english.others) == ["+1 more class", "+2 more classes"])
    #expect([2, 3].map(english.classes) == ["2 classes", "3 classes"])
  }

  @Test func theAgeOfOldData() {
    #expect(
      french.notUpdated(since: instant("2026-12-14T23:30:00Z"))
        == "Vos cours ne sont plus mis à jour depuis le 15\u{A0}déc.")
    #expect(french.updated(on: instant("2026-12-14T23:30:00Z")) == "Mis à jour le 15\u{A0}déc.")
    #expect(english.updated(on: instant("2026-12-14T23:30:00Z")) == "Updated 15\u{A0}Dec")
  }

  @Test func theEndOfAListThatHasClasses() {
    let day = Day("2026-12-27")!
    #expect(french.nothingElse(through: day) == "Rien d’autre jusqu’au 27\u{A0}déc.")
    #expect(english.nothingElse(through: day) == "Nothing else through 27\u{A0}Dec")
  }

  @Test func theFullNameOfADay() {
    #expect(french.fullName(of: Day("2026-12-14")!) == "Lundi 14 déc.")
  }

  @Test func aHolidaySaysItsLastDay() {
    let vacation = Example.named("holiday").document.allDay[0]
    #expect(french.days(vacation) == "Jusqu’au 28\u{A0}déc.")
    #expect(english.days(vacation) == "Through 28\u{A0}Dec")
    let oneDay = AllDayEvent(
      uid: "a", title: nil, location: nil, firstDay: vacation.firstDay,
      dayAfterLast: vacation.firstDay.adding(1), color: "#3F51B5", isExam: false, teachers: [],
      tasksLeft: 0)
    #expect(french.days(oneDay) == "Toute la journée")
  }

  @Test func oneSentenceForVoiceOver() {
    let example = Example.named("day-of-classes")
    func face(_ text: String) -> String {
      FaceText(Face(at: instant(text), example.document), example.words).spoken
    }
    #expect(face("2026-12-14T07:30:00+01:00") == "Algorithmique, B204, à 08:00")
    #expect(face("2026-12-14T08:05:00+01:00") == "Algorithmique, B204, commencé à 08:00")
    #expect(
      face("2026-12-14T13:00:00+01:00")
        == "Partiel de physique, C112, à 14:00, Examen, 1 autre cours")
    #expect(face("2026-12-14T17:00:00+01:00") == "Anglais, jusqu’à 17:30")
    #expect(face("2026-12-14T18:00:00+01:00") == "Sans titre, B101, Demain à 09:00")
    #expect(
      face("2026-12-28T18:00:00+01:00") == "Ouvrez TimeCalendar sur l’iPhone, données anciennes")
    #expect(
      example.words.spoken(example.document.events[0], isInProgress: true)
        == "En cours, Algorithmique, B204, de 08:00 à 10:00, 2 tâches")
    #expect(
      example.words.spoken(example.document.events[1], isInProgress: false, others: 1)
        == "Analyse, Amphi A, de 10:15 à 12:15, 1 autre cours")
  }
}
