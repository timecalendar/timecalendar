import Foundation
import Testing

@testable import WatchCore

@Suite struct ReadingTests {
  private let stored = Example.named("day-of-classes").document!
  /// The stored document as bytes, with one text replaced.
  private func bytes(_ text: String = "", _ replacement: String = "") throws -> Data {
    let file = Example.folder.appendingPathComponent("day-of-classes.json")
    let json = String(decoding: Example.documentData(in: try Data(contentsOf: file)), as: UTF8.self)
    guard !text.isEmpty else { return Data(json.utf8) }
    try #require(json.contains(text))
    return Data(json.replacingOccurrences(of: text, with: replacement).utf8)
  }

  private func revision(_ revision: Int64) throws -> Data {
    try bytes("\"revision\":\(stored.revision)", "\"revision\":\(revision)")
  }

  private func allDayEvent(first: String, dayAfterLast: String) -> String {
    """
    {"uid":"a","title":null,"location":null,"firstDay":"\(first)","dayAfterLast":"\(dayAfterLast)",
    "color":"#607D8B","isExam":false,"teachers":[],"tasksLeft":0}
    """
  }

  @Test func aNewerDocumentReplacesTheStoredOne() throws {
    let next = stored.revision + 1
    guard case .keep(let document) = Arrival(try revision(next), stored: stored.revision) else {
      Issue.record("Not kept")
      return
    }
    #expect(document.revision == next)
    #expect(document.events == stored.events)
  }

  @Test func theFirstDocumentIsKept() throws {
    #expect(Arrival(try bytes(), stored: nil) == .keep(stored))
  }

  @Test func anOlderOneOrTheSameChangesNothing() throws {
    #expect(Arrival(try revision(stored.revision - 1), stored: stored.revision) == .notNewer)
    #expect(Arrival(try bytes(), stored: stored.revision) == .notNewer)
  }

  @Test func classesDoNotComeBackAfterTheDataWasErased() throws {
    let erased = try bytes("\"ready\"", "\"empty\"")
    guard case .document(let empty) = Reading(erased) else {
      Issue.record("Not read")
      return
    }
    #expect(Arrival(try revision(empty.revision - 1), stored: empty.revision) == .notNewer)
    #expect(Face(at: instant("2026-12-14T07:30:00+01:00"), empty).content
      == .nothingAhead(.openPhone(.noCalendar)))
  }

  @Test func aVersionOfTomorrowAsksForAnUpdate() {
    let other = Data(#"{"version":2,"revision":"another shape"}"#.utf8)
    #expect(Arrival(other, stored: stored.revision) == .needsUpdate)
    #expect(Arrival(other, stored: nil) == .needsUpdate)
  }

  @Test func aBrokenFileIsNeverKept() throws {
    let whole = try bytes()
    #expect(Arrival(Data(), stored: stored.revision) == .unreadable)
    #expect(Arrival(whole.prefix(whole.count / 2), stored: stored.revision) == .unreadable)
    #expect(Arrival(Data("{}".utf8), stored: stored.revision) == .unreadable)
  }

  @Test(arguments: [0, -1])
  func aVersionThatNeverExistedIsNotKept(_ version: Int) throws {
    let other = try bytes("\"version\":1", "\"version\":\(version)")
    #expect(Arrival(other, stored: nil) == .unreadable)
  }

  @Test(arguments: [
    // The sender forgot the age: read as null, old data would look fresh.
    ("\"refreshedAt\"", "\"forgotten\""),
    ("Europe\\/Paris", "Europe\\/Nowhere"),
    ("\"ready\"", "\"unknown\""),
    // The sender forgot the names, or the rooms.
    ("\"title\"", "\"forgotten\""),
    ("\"location\"", "\"forgotten\""),
  ])
  func aFieldThatIsNotUnderstoodRefusesTheDocument(_ text: String, _ replacement: String) throws {
    #expect(Arrival(try bytes(text, replacement), stored: nil) == .unreadable)
  }

  @Test(arguments: ["title", "location", "firstDay"])
  func anAllDayEventNeedsItsFieldsToo(_ field: String) throws {
    let event = allDayEvent(first: "2026-12-14", dayAfterLast: "2026-12-15")
    let whole = try bytes("\"allDay\":[]", "\"allDay\":[\(event)]")
    #expect(Reading(whole) != .unreadable)
    let cut = event.replacingOccurrences(of: "\"\(field)\"", with: "\"forgotten\"")
    #expect(Reading(try bytes("\"allDay\":[]", "\"allDay\":[\(cut)]")) == .unreadable)
  }

  @Test(arguments: [
    "2026-11-31T08:00:00+01:00", "2026-13-01T08:00:00+01:00", "2027-02-29T08:00:00+01:00",
    "2026-12-14T24:00:00+01:00", "2026-12-14T08:60:00+01:00", "2026-12-14T08:00:00+25:00",
    "2026-12-14T08:00:00+01:00 or later", "2026-12-14T08:00:00.000Z.", " 2026-12-14T08:00:00Z",
    "2026-12-14T08:00:00", "2026-12-14 08:00", "2026-12-14", "",
  ])
  func aBrokenDateRefusesTheDocument(_ date: String) throws {
    #expect(Reading(try bytes("2026-12-14T08:00:00+01:00", date)) == .unreadable)
  }

  /// The example with other hours for its first class, or with an all-day event.
  private func changed(_ start: String, _ end: String) throws -> WatchDocument? {
    let written = String(decoding: try bytes("2026-12-14T08:00:00+01:00", start), as: UTF8.self)
      .replacingOccurrences(of: "2026-12-14T10:00:00+01:00", with: end)
    guard case .document(let document) = Reading(Data(written.utf8)) else { return nil }
    return document
  }

  private func withAllDay(_ first: String, _ dayAfterLast: String) throws -> WatchDocument? {
    let event = allDayEvent(first: first, dayAfterLast: dayAfterLast)
    let written = try bytes("\"allDay\":[]", "\"allDay\":[\(event)]")
    guard case .document(let document) = Reading(written) else { return nil }
    return document
  }

  /// One bad line of a school must not freeze the watch, and must not make its days look free.
  @Test(arguments: [
    ("2026-12-14T08:00:00+01:00", "2026-12-14T07:00:00+01:00", ["2026-12-14"]),
    // One of the two is wrong, and nobody knows which.
    ("2026-12-20T08:00:00+01:00", "2026-12-16T09:00:00+01:00", ["2026-12-16", "2026-12-20"]),
    ("2027-12-14T08:00:00+01:00", "2026-12-14T10:00:00+01:00", ["2026-12-14"]),
    // 24 hours, then until midnight, which is not a part of the next day.
    ("2026-12-14T08:00:00+01:00", "2026-12-15T08:00:00+01:00", ["2026-12-14", "2026-12-15"]),
    ("2026-12-14T00:00:00+01:00", "2026-12-16T00:00:00+01:00", ["2026-12-14", "2026-12-15"]),
    // After the end of the data, those days are not known anyway.
    ("2026-12-26T08:00:00+01:00", "2036-12-26T08:00:00+01:00", ["2026-12-26", "2026-12-27"]),
  ])
  func anEventWithBadHoursIsLeftOutButItsDaysAreNotCertain(
    _ start: String, _ end: String, _ days: [String]
  ) throws {
    let document = try #require(try changed(start, end))
    #expect(document.events == Array(stored.events.dropFirst()))
    #expect(document.notCertain(from: Day("2026-12-01")!) == days.map { Day($0)! })
  }

  @Test(arguments: [
    ("2026-12-15", "2026-12-15", ["2026-12-15"]),
    ("2026-12-20", "2026-12-17", ["2026-12-16", "2026-12-20"]),
  ])
  func anAllDayEventWithBadDaysToo(_ first: String, _ after: String, _ days: [String]) throws {
    let document = try #require(try withAllDay(first, after))
    #expect(document.allDay.isEmpty)
    #expect(document.notCertain(from: Day("2026-12-01")!) == days.map { Day($0)! })
  }

  @Test func whatBeginsAtTheEndOfTheDataIsLeftOut() throws {
    for start in ["2026-12-28T00:00:00+01:00", "2026-12-28T08:00:00+01:00"] {
      let document = try #require(try changed(start, "2026-12-28T09:00:00+01:00"))
      #expect(document.events == Array(stored.events.dropFirst()))
      #expect(document.notCertain(from: Day("2026-12-01")!).isEmpty)
    }
    #expect(try withAllDay("2026-12-28", "2026-12-29") == stored)
  }

  @Test func anEventThatEndsWhenItBeginsIsKept() throws {
    let start = "2026-12-14T08:00:00+01:00"
    let document = try #require(try changed(start, start))
    #expect(document.events.count == stored.events.count)
    #expect(document.notCertain(from: Day("2026-12-01")!).isEmpty)
  }

  /// A clock that was far ahead is repaired by the iPhone, never by the watch.
  @Test func aLowerRevisionIsNeverKeptEvenAfterOneOfTheFuture() throws {
    guard case .document(let future) = Reading(try revision(stored.revision * 2)) else {
      Issue.record("Not read")
      return
    }
    #expect(Arrival(try bytes(), stored: future.revision) == .notNewer)
    #expect(Arrival(try revision(future.revision + 1), stored: future.revision) != .notNewer)
  }

  @Test(arguments: [
    "2026-12-14T07:00:00Z", "2026-12-14T07:00:00.000Z", "2026-12-14T08:00:00+01:00",
    "2026-12-14T12:30:00+05:30", "2026-12-14T03:30:00-03:30", "2026-12-13T23:00:00-08:00",
  ])
  func theSameInstantHasManyOffsets(_ text: String) {
    #expect(Date(strictly: text) == Date(timeIntervalSince1970: 1_797_231_600))
  }

  @Test func readsTheInstantsOfTypeScript() throws {
    let written = try bytes("2026-12-14T08:00:00+01:00", "2026-12-14T07:00:00.000Z")
    #expect(Reading(written) == .document(stored))
  }

  @Test func readsARevisionThatIsLargerThanA32BitNumber() {
    #expect(stored.revision > Int64(Int32.max))
  }
}
