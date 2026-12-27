import Foundation
import Testing

@testable import WatchCore

@Suite struct NoticeTests {
  private let now = instant("2026-12-14T10:00:00+01:00")

  /// The class of 08:00 ends before it begins, unless `isCertain`.
  private func notice(refreshedAt: String, isCertain: Bool = true, needsUpdate: Bool = false)
    throws -> Notice?
  {
    let end = isCertain ? "09" : "07"
    func event(_ uid: String, _ start: String, _ end: String) -> String {
      """
      {"uid":"\(uid)","title":null,"location":null,"startsAt":"2026-12-14T\(start):00:00+01:00",
      "endsAt":"2026-12-14T\(end):00:00+01:00","color":"#607D8B","isExam":false,"teachers":[],
      "tasksLeft":0}
      """
    }
    let keeper = DocumentKeeper(nil)
    keeper.receive(
      Data(
        """
        {"version":1,"revision":1,"locale":"fr","timeZone":"Europe/Paris","state":"ready",
        "through":"2026-12-28T00:00:00+01:00","refreshedAt":"\(refreshedAt)",
        "events":[\(event("a", "08", end)),\(event("b", "14", "16"))],"allDay":[]}
        """.utf8))
    if needsUpdate { keeper.receive(Data(#"{"version":2}"#.utf8)) }
    let document = try #require(keeper.holding.document)
    return Notice(keeper.holding, Agenda(at: now, document), at: now, WatchWords(document))
  }

  private let fresh = "2026-12-14T06:30:00+01:00"
  private let old = "2026-12-09T06:30:00+01:00"

  @Test func nothingToSay() throws {
    #expect(try notice(refreshedAt: fresh) == nil)
  }

  @Test func hoursThatCouldNotBeRead() throws {
    let notice = try #require(try notice(refreshedAt: fresh, isCertain: false))
    #expect(notice.short == "Horaires à vérifier")
    #expect(
      notice.sentences == [
        "Des horaires du 14\u{A0}déc. n’ont pas pu être lus. Vérifiez ce jour dans l’app."
      ])
  }

  /// One line, and the screen behind it says everything.
  @Test func oldDataGoesFirst() throws {
    let notice = try #require(
      try notice(refreshedAt: old, isCertain: false, needsUpdate: true))
    #expect(notice.short == "Pas à jour depuis 5\u{A0}j")
    #expect(notice.sentences.count == 3)
    #expect(notice.sentences[0] == "Vos cours ne sont plus mis à jour depuis le 9\u{A0}déc.")
  }

  @Test func theAppToUpdate() throws {
    let notice = try #require(try notice(refreshedAt: fresh, needsUpdate: true))
    #expect(notice.short == "App à mettre à jour")
    #expect(notice.sentences == ["Mettez à jour TimeCalendar sur la montre"])
  }
}
