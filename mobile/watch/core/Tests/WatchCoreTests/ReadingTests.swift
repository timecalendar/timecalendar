import Foundation
import Testing

@testable import WatchCore

@Suite struct ReadingTests {
  private let stored = Example.named("day-of-classes").document!
  /// Later than the revision of the example, in a few hours.
  private let now = instant("2026-12-14T07:30:00+01:00")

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
    guard case .keep(let document) = Arrival(try revision(next), stored: stored, at: now) else {
      Issue.record("Not kept")
      return
    }
    #expect(document.revision == next)
    #expect(document.events == stored.events)
  }

  @Test func theFirstDocumentIsKept() throws {
    #expect(Arrival(try bytes(), stored: nil, at: now) == .keep(stored))
  }

  @Test func anOlderOneOrTheSameChangesNothing() throws {
    #expect(Arrival(try revision(stored.revision - 1), stored: stored, at: now) == .notNewer)
    #expect(Arrival(try bytes(), stored: stored, at: now) == .notNewer)
  }

  @Test func classesDoNotComeBackAfterTheDataWasErased() throws {
    let erased = try bytes("\"ready\"", "\"empty\"")
    guard case .document(let empty) = Reading(erased) else {
      Issue.record("Not read")
      return
    }
    #expect(Arrival(try revision(empty.revision - 1), stored: empty, at: now) == .notNewer)
    #expect(Face(at: instant("2026-12-14T07:30:00+01:00"), empty).content
      == .nothingAhead(.openPhone(.noCalendar)))
  }

  @Test func aVersionOfTomorrowAsksForAnUpdate() {
    let other = Data(#"{"version":2,"revision":"another shape"}"#.utf8)
    #expect(Arrival(other, stored: stored, at: now) == .needsUpdate)
    #expect(Arrival(other, stored: nil, at: now) == .needsUpdate)
  }

  @Test func aBrokenFileIsNeverKept() throws {
    let whole = try bytes()
    #expect(Arrival(Data(), stored: stored, at: now) == .unreadable)
    #expect(Arrival(whole.prefix(whole.count / 2), stored: stored, at: now) == .unreadable)
    #expect(Arrival(Data("{}".utf8), stored: stored, at: now) == .unreadable)
  }

  @Test(arguments: [0, -1])
  func aVersionThatNeverExistedIsNotKept(_ version: Int) throws {
    let other = try bytes("\"version\":1", "\"version\":\(version)")
    #expect(Arrival(other, stored: nil, at: now) == .unreadable)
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
    #expect(Arrival(try bytes(text, replacement), stored: nil, at: now) == .unreadable)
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

  /// One bad line of a school must not freeze the watch on its last document.
  @Test(arguments: [
    ("it ends when it begins", "2026-12-14T08:00:00+01:00", "2026-12-14T08:00:00+01:00"),
    ("it ends before it begins", "2026-12-14T08:00:00+01:00", "2026-12-14T07:00:00+01:00"),
    ("it lasts 24 hours", "2026-12-14T08:00:00+01:00", "2026-12-15T08:00:00+01:00"),
    ("it begins at the end of the data", "2026-12-28T00:00:00+01:00", "2026-12-28T01:00:00+01:00"),
    ("it begins after the end", "2026-12-28T08:00:00+01:00", "2026-12-28T09:00:00+01:00"),
  ])
  func anEventWithBrokenHoursIsLeftOut(_ why: String, _ start: String, _ end: String) throws {
    let written = String(decoding: try bytes("2026-12-14T08:00:00+01:00", start), as: UTF8.self)
      .replacingOccurrences(of: "2026-12-14T10:00:00+01:00", with: end)
    guard case .document(let document) = Reading(Data(written.utf8)) else {
      Issue.record("Refused")
      return
    }
    #expect(document.events == Array(stored.events.dropFirst()))
  }

  @Test(arguments: [("2026-12-15", "2026-12-15"), ("2026-12-28", "2026-12-29")])
  func anAllDayEventWithBrokenDaysIsLeftOut(_ first: String, _ dayAfterLast: String) throws {
    let event = allDayEvent(first: first, dayAfterLast: dayAfterLast)
    #expect(Reading(try bytes("\"allDay\":[]", "\"allDay\":[\(event)]")) == .document(stored))
  }

  // MARK: An iPhone whose clock was far ahead, then a new one

  private func milliseconds(_ date: Date) -> Int64 { Int64(date.timeIntervalSince1970 * 1000) }
  private let day: Int64 = 24 * 60 * 60 * 1000

  private func isKept(_ received: Int64, after stored: Int64) throws -> Bool {
    guard case .document(let document) = Reading(try revision(stored)) else { return false }
    if case .keep = Arrival(try revision(received), stored: document, at: now) { return true }
    return false
  }

  @Test func aDocumentOfTodayReplacesOneOfTheFuture() throws {
    let today = milliseconds(now)
    #expect(try isKept(today, after: today + 400 * day))
    #expect(try isKept(today + day, after: today + day + 1))
    // Up to a day ahead, the clocks only disagree: the order stays.
    #expect(try !isKept(today, after: today + day))
    // Two of the future keep their order.
    #expect(try !isKept(today + day + 1, after: today + 400 * day))
    #expect(try isKept(today + 401 * day, after: today + 400 * day))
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
