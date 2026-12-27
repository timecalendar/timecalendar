import Foundation
import Testing

@testable import WatchCore

/// A file that the tests lock, or fill the disk under.
private final class FakeDisk: @unchecked Sendable {
  var data: Data?
  var isLocked = false
  var isFull = false
  /// The disk answers with an error, for a reason that passes.
  var isFailing = false
  private(set) var writes = 0

  var file: DocumentFile {
    DocumentFile(
      read: { [self] in
        if isLocked { throw CocoaError(.fileReadNoPermission) }
        if isFailing { throw CocoaError(.fileReadUnknown) }
        guard let data else { throw CocoaError(.fileReadNoSuchFile) }
        return data
      },
      write: { [self] data in
        if isLocked { throw CocoaError(.fileWriteNoPermission) }
        if isFull { throw CocoaError(.fileWriteOutOfSpace) }
        self.data = data
        writes += 1
      })
  }
}

@Suite struct DocumentKeeperTests {
  private let disk = FakeDisk()

  private func bytes(_ revision: Int64, state: String = "ready") -> Data {
    Data(
      """
      {"version":1,"revision":\(revision),"locale":"fr","timeZone":"Europe/Paris","state":"\(state)",
      "through":"2026-12-28T00:00:00+01:00","refreshedAt":null,"events":[],"allDay":[]}
      """.utf8)
  }
  private let newerVersion = Data(#"{"version":2}"#.utf8)
  private func newerVersion(_ revision: Int64) -> Data {
    Data(#"{"version":2,"revision":\#(revision)}"#.utf8)
  }

  private func keeper() -> DocumentKeeper { DocumentKeeper(disk.file) }

  @Test func twoDocumentsInDisorder() {
    let keeper = keeper()
    #expect(keeper.receive(bytes(2)))
    #expect(!keeper.receive(bytes(1)))
    #expect(keeper.holding.document?.revision == 2)
    #expect(keeper.kept == .revision(2))
    #expect(disk.data == bytes(2))
  }

  /// A document comes by three ways. The face is drawn again only when the file changed.
  @Test func theSameDocumentThreeTimesIsWrittenOnce() {
    let keeper = keeper()
    #expect([1, 2, 3].map { _ in keeper.receive(bytes(5)) } == [true, false, false])
    #expect(disk.writes == 1)
  }

  @Test func theNextStartReadsTheFile() {
    keeper().receive(bytes(3))
    let next = keeper()
    #expect(next.kept == .unknown)
    #expect(!next.refresh())
    #expect(next.holding.document?.revision == 3)
    #expect(next.kept == .revision(3))
    #expect(!next.receive(bytes(3)))
  }

  @Test func nothingWasReceived() {
    let keeper = keeper()
    keeper.refresh()
    #expect(keeper.holding == DocumentKeeper.Holding())
    #expect(keeper.kept == .nothing)
  }

  @Test func anUnknownVersionKeepsTheDocumentAndAsksForAnUpdate() {
    let keeper = keeper()
    keeper.receive(bytes(1))
    #expect(!keeper.receive(newerVersion))
    #expect(keeper.holding.needsUpdate)
    #expect(keeper.holding.document?.revision == 1)
    #expect(keeper.kept == .revision(1))
    // A late one does not take the message away. A new one that is understood does.
    keeper.receive(bytes(1))
    #expect(keeper.holding.needsUpdate)
    keeper.receive(bytes(2))
    #expect(!keeper.holding.needsUpdate)
  }

  /// The iPhone went to a new version, and a document of its old version comes after it.
  @Test func onlyADocumentNewerThanTheUnknownOneTakesTheMessageAway() {
    disk.data = bytes(10)
    disk.isLocked = true
    let keeper = keeper()
    keeper.receive(newerVersion(14))
    keeper.receive(newerVersion(12))
    keeper.receive(bytes(13))
    disk.isLocked = false
    keeper.refresh()
    #expect(keeper.holding.document?.revision == 13)
    #expect(keeper.holding.needsUpdate)

    keeper.receive(bytes(15))
    #expect(!keeper.holding.needsUpdate)
    // A late one.
    keeper.receive(newerVersion(14))
    #expect(!keeper.holding.needsUpdate)
  }

  @Test func aBrokenMessageChangesNothing() {
    let keeper = keeper()
    keeper.receive(bytes(1))
    let before = keeper.holding
    #expect(!keeper.receive(Data("{".utf8)))
    #expect(keeper.holding == before)
  }

  /// The open app shows the document, and it is written once there is room again.
  @Test func aFullDiskLosesNothing() {
    let keeper = keeper()
    keeper.receive(bytes(1))
    disk.isFull = true
    #expect(!keeper.receive(bytes(2)))
    #expect(keeper.holding.document?.revision == 2)
    #expect(keeper.kept == .revision(1))
    #expect(disk.data == bytes(1))

    disk.isFull = false
    // The same document again, by another way.
    #expect(keeper.receive(bytes(2)))
    #expect(keeper.kept == .revision(2))
    #expect(disk.data == bytes(2))
  }

  @Test func afterAFullDiskOpeningTheAppIsEnough() {
    let keeper = keeper()
    disk.isFull = true
    keeper.receive(bytes(1))
    #expect(keeper.kept == .nothing)
    disk.isFull = false
    #expect(keeper.refresh())
    #expect(disk.data == bytes(1))
  }

  @Test func withoutTheAppGroupTheOpenAppStillShowsTheDocument() {
    let keeper = DocumentKeeper(nil)
    #expect(!keeper.receive(bytes(1)))
    #expect(keeper.holding.document?.revision == 1)
    #expect(keeper.kept == .nothing)
  }

  /// "Nothing was received" would be wrong, and so would the revision given to the iPhone.
  @Test func beforeTheFirstUnlockTheFileIsNotMissing() {
    disk.data = bytes(4)
    disk.isLocked = true
    let keeper = keeper()
    keeper.refresh()
    #expect(keeper.holding.isLocked)
    #expect(keeper.kept == .unknown)

    disk.isLocked = false
    keeper.refresh()
    #expect(!keeper.holding.isLocked)
    #expect(keeper.holding.document?.revision == 4)
  }

  /// The timetable could have been erased since: the older one must not be seen, not even for the
  /// time of the lock.
  @Test func whatArrivesBeforeTheUnlockIsNotShown() {
    disk.data = bytes(4, state: "empty")
    disk.isLocked = true
    let keeper = keeper()
    #expect(!keeper.receive(bytes(3)))
    #expect(keeper.holding.isLocked)
    #expect(keeper.holding.document == nil)
  }

  @Test func aReadThatFailsNeverUndoesAnErase() {
    disk.data = bytes(4, state: "empty")
    disk.isFailing = true
    let keeper = keeper()
    keeper.refresh()
    #expect(!keeper.receive(bytes(3)))
    #expect(disk.data == bytes(4, state: "empty"))
    #expect(keeper.holding.document == nil)
    #expect(keeper.holding.hasReadFailed)
    // The iPhone is not told that the watch holds nothing.
    #expect(keeper.kept == .unknown)

    disk.isFailing = false
    #expect(!keeper.receive(bytes(3)))
    #expect(keeper.holding.document?.state == .empty)
    #expect(!keeper.holding.hasReadFailed)
    #expect(keeper.kept == .revision(4))
    #expect(disk.writes == 0)
  }

  @Test func whatArrivesWhileTheReadFailsIsStoredAfterIt() {
    disk.data = bytes(4)
    disk.isFailing = true
    let keeper = keeper()
    keeper.receive(bytes(6))
    keeper.receive(bytes(5))
    disk.isFailing = false
    #expect(keeper.refresh())
    #expect(keeper.holding.document?.revision == 6)
    #expect(disk.data == bytes(6))
  }

  /// Left by a newer watch app: only its revision is understood.
  @Test func aFileOfANewerVersionIsNotReplacedByAnOlderDocument() {
    let newer = Data(#"{"version":2,"revision":4,"classes":[]}"#.utf8)
    disk.data = newer
    let keeper = keeper()
    #expect(!keeper.receive(bytes(3)))
    #expect(disk.data == newer)
    #expect(keeper.holding.document == nil)
    #expect(keeper.holding.needsUpdate)
    #expect(keeper.kept == .revision(4))

    #expect(keeper.receive(bytes(5)))
    #expect(!keeper.holding.needsUpdate)
    #expect(disk.data == bytes(5))
  }

  /// A late document, older than the file, does not take the message away.
  @Test func whatWaitedIsTakenInItsOrder() {
    disk.data = bytes(4)
    disk.isLocked = true
    let keeper = keeper()
    keeper.receive(newerVersion)
    keeper.receive(bytes(3))
    disk.isLocked = false
    keeper.refresh()
    #expect(keeper.holding.needsUpdate)
    keeper.receive(bytes(5))
    #expect(!keeper.holding.needsUpdate)
  }

  @Test func whatArrivesBeforeTheUnlockIsComparedAfterIt() {
    for (arrived, expected) in [(5, 5), (3, 4)] as [(Int64, Int64)] {
      disk.data = bytes(4)
      disk.isLocked = true
      let keeper = keeper()
      #expect(!keeper.receive(bytes(arrived)))
      disk.isLocked = false
      #expect(keeper.refresh() == (arrived > 4))
      #expect(keeper.holding.document?.revision == expected)
      #expect(keeper.kept == .revision(expected))
      #expect(disk.data == bytes(expected))
    }
  }

  @Test func aFileThatCannotBeReadIsReplaced() {
    disk.data = Data("{".utf8)
    let keeper = keeper()
    #expect(keeper.receive(bytes(1)))
    #expect(disk.data == bytes(1))
  }

  /// The timetable could have been erased since: what is older than the damaged file stays out. The
  /// same document again repairs it, and the iPhone sends it when it reads an older revision.
  @Test func aDamagedFileKeepsItsPlaceInTheOrder() {
    let damaged = Data(#"{"version":1,"revision":4,"state":"em"}"#.utf8)
    disk.data = damaged
    let keeper = keeper()
    #expect(!keeper.receive(bytes(3)))
    #expect(disk.data == damaged)
    #expect(keeper.holding.document == nil)
    #expect(keeper.kept == .revision(3))

    #expect(keeper.receive(bytes(4)))
    #expect(disk.data == bytes(4))
    #expect(keeper.kept == .revision(4))
  }

  @Test(arguments: [Int64.min, -1, 0])
  func aDamagedRevisionIsNotACrash(_ revision: Int64) {
    disk.data = Data(#"{"revision":\#(revision)}"#.utf8)
    #expect(keeper().receive(bytes(1)))
  }

  @Test func theFileOnARealDisk() throws {
    let folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
    let file = DocumentFile(folder.appendingPathComponent("document.json"))
    #expect(file.content == .nothing)
    #expect(throws: (any Error).self) { try file.write(bytes(1)) }

    try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
    defer { try? FileManager.default.removeItem(at: folder) }
    let keeper = DocumentKeeper(file)
    #expect(keeper.receive(bytes(1)))
    #expect(keeper.receive(bytes(2)))
    guard case .document(let document) = file.content else {
      Issue.record("Not read")
      return
    }
    #expect(document.revision == 2)
  }
}

@Suite struct StepLogTests {
  @Test func twoFilesBecomeOneText() throws {
    let folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
    try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
    defer { try? FileManager.default.removeItem(at: folder) }
    let app = StepLog(folder.appendingPathComponent("app.json"))
    let face = StepLog(folder.appendingPathComponent("widget.json"))
    #expect(StepLog.text([app, face]) == nil)

    app.record("document stored", revision: 7, at: Date(timeIntervalSince1970: 1.5))
    face.record("face redrawn", revision: 7, at: Date(timeIntervalSince1970: 3))
    app.record("answer sent", at: Date(timeIntervalSince1970: 2))
    let text = try #require(StepLog.text([app, face]))
    let steps = try JSONDecoder().decode([WatchStep].self, from: Data(text.utf8))
    #expect(steps.map(\.name) == ["document stored", "answer sent", "face redrawn"])
    #expect(steps.map(\.at) == [1500, 2000, 3000])
    #expect(steps.map(\.revision) == [7, nil, 7])
  }

  @Test func onlyTheLastStepsStay() throws {
    let url = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
    defer { try? FileManager.default.removeItem(at: url) }
    let log = StepLog(url)
    for index in 0...StepLog.limit { log.record("\(index)") }
    #expect(log.steps.count == StepLog.limit)
    #expect(log.steps.first?.name == "1")
  }

  @Test func aStoreBuildRecordsNothing() {
    let log = StepLog(nil)
    log.record("document stored")
    #expect(log.steps.isEmpty)
    #expect(StepLog.app.steps.isEmpty)
  }
}
