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

  @Test func aNewerDocumentReplacesTheStoredOne() throws {
    let next = stored.revision + 1
    guard case .keep(let document) = Arrival(try revision(next), stored: stored) else {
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
    #expect(Arrival(try revision(stored.revision - 1), stored: stored) == .notNewer)
    #expect(Arrival(try bytes(), stored: stored) == .notNewer)
  }

  @Test func classesDoNotComeBackAfterTheDataWasErased() throws {
    let erased = try bytes("\"ready\"", "\"empty\"")
    guard case .document(let empty) = Reading(erased) else {
      Issue.record("Not read")
      return
    }
    #expect(Arrival(try revision(empty.revision - 1), stored: empty) == .notNewer)
    #expect(Face(at: instant("2026-12-14T07:30:00+01:00"), empty).content
      == .nothingAhead(.openPhone(.noCalendar)))
  }

  @Test func aVersionOfTomorrowAsksForAnUpdate() {
    let other = Data(#"{"version":2,"revision":"another shape"}"#.utf8)
    #expect(Arrival(other, stored: stored) == .needsUpdate)
    #expect(Arrival(other, stored: nil) == .needsUpdate)
  }

  @Test func aBrokenFileIsNeverKept() throws {
    let whole = try bytes()
    #expect(Arrival(Data(), stored: stored) == .unreadable)
    #expect(Arrival(whole.prefix(whole.count / 2), stored: stored) == .unreadable)
    #expect(Arrival(Data("{}".utf8), stored: stored) == .unreadable)
  }

  @Test(arguments: [
    // The sender forgot the age: read as null, old data would look fresh.
    ("\"refreshedAt\"", "\"forgotten\""),
    ("Europe\\/Paris", "Europe\\/Nowhere"),
    ("2026-12-14T08:00:00+01:00", "2026-12-14 08:00"),
    ("\"ready\"", "\"unknown\""),
  ])
  func aFieldThatIsNotUnderstoodRefusesTheDocument(_ text: String, _ replacement: String) throws {
    #expect(Arrival(try bytes(text, replacement), stored: nil) == .unreadable)
  }

  @Test func readsTheInstantsOfTypeScript() throws {
    let written = try bytes("2026-12-14T08:00:00+01:00", "2026-12-14T07:00:00.000Z")
    #expect(Reading(written) == .document(stored))
  }

  @Test func readsARevisionThatIsLargerThanA32BitNumber() {
    #expect(stored.revision > Int64(Int32.max))
  }
}
