import Foundation
import WatchCore

// The receiver of the watch with a false session, and documents packed by the code of the iPhone
// (modules/watch-link). ci-watch-link.yml runs it on a Mac: Foundation on Linux cannot compress.

final class FalseSession: PhoneSession {
  var isActivated = true
  var hasContentPending = false
  /// A read of the context that began does not end before `letRead`.
  private let reading = DispatchSemaphore(value: 1)
  func holdReads() { reading.wait() }
  func letRead() { reading.signal() }
  private var context: [String: Any] = [:]
  var receivedApplicationContext: [String: Any] {
    get {
      reading.wait()
      defer { reading.signal() }
      return context
    }
    set { context = newValue }
  }
  var answers: [[String: Any]] = []
  var activations = 0
  func activate() { activations += 1 }
  func updateApplicationContext(_ context: [String: Any]) throws { answers.append(context) }
}

final class FalseDisk: @unchecked Sendable {
  var data: Data?
  var isLocked = false
  var isFull = false
  var isFailing = false
  private let writing = DispatchSemaphore(value: 1)

  /// A write that began does not end before `letWrite`.
  func holdWrites() { writing.wait() }
  func letWrite() { writing.signal() }

  var file: DocumentFile {
    DocumentFile(
      read: { [self] in
        if isLocked { throw CocoaError(.fileReadNoPermission) }
        if isFailing { throw CocoaError(.fileReadUnknown) }
        guard let data else { throw CocoaError(.fileReadNoSuchFile) }
        return data
      },
      write: { [self] in
        writing.wait()
        defer { writing.signal() }
        if isFull { throw CocoaError(.fileWriteOutOfSpace) }
        data = $0
      })
  }
}

final class Watch {
  let session = FalseSession()
  let disk: FalseDisk
  var shown: DocumentKeeper.Holding?
  var redraws = 0
  private(set) var receiver: PhoneReceiver!

  init(
    _ disk: FalseDisk = FalseDisk(), steps: [StepLog] = [], now: @escaping () -> Date = { Date() }
  ) {
    self.disk = disk
    receiver = PhoneReceiver(
      session: session, keeper: DocumentKeeper(disk.file), steps: steps,
      onHolding: { [unowned self] in shown = $0 }, redrawFace: { [unowned self] in redraws += 1 },
      now: now)
  }

  /// The revisions that the code of the iPhone reads in the answers.
  var kept: [Int64?] { session.answers.map { WatchEnvelope.keptRevision($0) } }
}

func document(_ revision: Int64, version: Int = 1) -> String {
  """
  {"version":\(version),"revision":\(revision),"locale":"fr","timeZone":"Europe/Paris",
  "state":"ready","through":"2026-12-28T00:00:00+01:00","refreshedAt":null,"events":[],"allDay":[]}
  """
}

/// As the iPhone sends it, by any of the three ways.
func message(_ text: String) throws -> [String: Any] {
  WatchEnvelope.pack(try WatchEnvelope.compress(text), sentAt: 1)
}

func expect<T: Equatable>(_ value: T, _ expected: T, line: Int = #line) {
  guard value != expected else { return }
  print("main.swift:\(line): \(value) is not \(expected)")
  exit(1)
}

var passed = 0
func test(_ name: String, _ body: () async throws -> Void) async {
  do { try await body() } catch {
    print("\(name): \(error)")
    exit(1)
  }
  passed += 1
}

await test("a document of the iPhone is stored, and its revision goes back") {
  let watch = Watch()
  watch.receiver.received(try message(document(1_797_000_000_000)))
  await watch.receiver.finishDeliveries()
  expect(watch.shown?.document?.revision, 1_797_000_000_000)
  expect(watch.disk.data, Data(document(1_797_000_000_000).utf8))
  expect(watch.kept, [1_797_000_000_000])
  expect(watch.redraws, 1)
}

await test("two documents in disorder: the older one is refused, and answered") {
  let watch = Watch()
  watch.receiver.received(try message(document(2)))
  watch.receiver.received(try message(document(1)))
  await watch.receiver.finishDeliveries()
  expect(watch.shown?.document?.revision, 2)
  expect(watch.kept, [2, 2])
  expect(watch.redraws, 1)
  // The system may not send a context equal to the last one.
  let sentAt = watch.session.answers.compactMap { $0["sentAt"] as? Int64 }
  expect(Set(sentAt).count, 2)
}

await test("the same document by three ways redraws the face once") {
  let watch = Watch()
  for _ in 1...3 { watch.receiver.received(try message(document(1))) }
  await watch.receiver.finishDeliveries()
  expect(watch.redraws, 1)
}

await test("a document of a newer app") {
  let watch = Watch()
  watch.receiver.received(try message(document(1)))
  watch.receiver.received(try message(document(9, version: 2)))
  await watch.receiver.finishDeliveries()
  expect(watch.shown?.needsUpdate, true)
  expect(watch.shown?.document?.revision, 1)
  expect(watch.kept, [1, 1])
}

await test("a message that is not a document changes nothing") {
  let watch = Watch()
  watch.receiver.refresh()
  let good = try message(document(1))
  for wrong in [[:], good.merging(["format": 2]) { $1 }, good.merging(["data": Data("no".utf8)]) { $1 }] {
    watch.receiver.received(wrong)
  }
  await watch.receiver.finishDeliveries()
  expect(watch.shown?.document == nil, true)
  expect(watch.kept, [nil, nil, nil, nil])
}

await test("the start says what the watch holds, or that it holds nothing") {
  let empty = Watch()
  empty.receiver.refresh()
  await empty.receiver.finishDeliveries()
  expect(empty.kept, [nil])
  expect(empty.redraws, 0)

  let disk = FalseDisk()
  disk.data = Data(document(7).utf8)
  let full = Watch(disk)
  full.receiver.refresh()
  await full.receiver.finishDeliveries()
  expect(full.kept, [7])
  expect(full.redraws, 0)
}

await test("the last context is stored when the session starts, if it was lost") {
  let watch = Watch()
  watch.session.receivedApplicationContext = try message(document(3))
  watch.receiver.activated()
  await watch.receiver.finishDeliveries()
  expect(watch.kept, [3])
  expect(watch.redraws, 1)
}

await test("before the first unlock, the watch says nothing of what it holds") {
  let disk = FalseDisk()
  disk.data = Data(document(4).utf8)
  disk.isLocked = true
  let watch = Watch(disk)
  watch.receiver.refresh()
  watch.receiver.received(try message(document(3)))
  await watch.receiver.finishDeliveries()
  expect(watch.kept, [])
  expect(watch.shown?.isLocked, true)

  disk.isLocked = false
  watch.receiver.refresh()
  await watch.receiver.finishDeliveries()
  expect(watch.shown?.document?.revision, 4)
  expect(watch.kept, [4])
}

await test("a full disk: the open app has the document, and the iPhone knows that it is not stored") {
  let watch = Watch()
  watch.disk.isFull = true
  watch.receiver.received(try message(document(5)))
  await watch.receiver.finishDeliveries()
  expect(watch.shown?.document?.revision, 5)
  expect(watch.kept, [nil])
  expect(watch.redraws, 0)

  watch.disk.isFull = false
  watch.receiver.refresh()
  await watch.receiver.finishDeliveries()
  expect(watch.kept, [nil, 5])
  expect(watch.redraws, 1)
}

await test("the background task waits for the session, for what is on its way, and for the file") {
  let watch = Watch()
  watch.session.isActivated = false
  watch.session.hasContentPending = true
  let late = try message(document(6))
  Task {
    try await Task.sleep(for: .milliseconds(200))
    watch.session.isActivated = true
    watch.receiver.activated()
    try await Task.sleep(for: .milliseconds(200))
    watch.receiver.received(late)
    watch.session.hasContentPending = false
  }
  await watch.receiver.finishDeliveries()
  expect(watch.disk.data, Data(document(6).utf8))
}

/// The end of the background task, seen from outside.
final class BackgroundTask: @unchecked Sendable {
  private(set) var isOver = false
  private var task: Task<Void, Never>?

  init(_ watch: Watch) {
    task = Task {
      await watch.receiver.finishDeliveries()
      isOver = true
    }
  }

  func expire() { task?.cancel() }

  func isOver(after milliseconds: Int) async throws -> Bool {
    try await Task.sleep(for: .milliseconds(milliseconds))
    return isOver
  }
}

await test("a second document during a slow write: the background task waits for both") {
  let watch = Watch()
  watch.disk.holdWrites()
  watch.receiver.received(try message(document(1)))
  let task = BackgroundTask(watch)
  expect(try await task.isOver(after: 200), false)

  // The second one is on its way, then it arrives behind the write.
  watch.session.hasContentPending = true
  watch.disk.letWrite()
  expect(try await task.isOver(after: 200), false)
  watch.receiver.received(try message(document(2)))
  watch.session.hasContentPending = false
  expect(try await task.isOver(after: 300), true)
  expect(watch.disk.data, Data(document(2).utf8))
}

await test("the background task waits for the last context, also when the system is slow to give it") {
  let disk = FalseDisk()
  disk.data = Data(document(4).utf8)
  let watch = Watch(disk)
  watch.session.isActivated = false
  watch.session.receivedApplicationContext = try message(document(5))
  watch.receiver.refresh()
  let task = BackgroundTask(watch)

  // The session is active before the receiver is told.
  watch.session.isActivated = true
  expect(try await task.isOver(after: 200), false)

  watch.session.holdReads()
  Task.detached { watch.receiver.activated() }
  expect(try await task.isOver(after: 200), false)
  watch.session.letRead()
  expect(try await task.isOver(after: 200), true)
  expect(watch.disk.data, Data(document(5).utf8))
}

await test("a read that failed is tried again, and what arrived is kept") {
  let watch = Watch()
  watch.disk.data = Data(document(4).utf8)
  watch.disk.isFailing = true
  watch.receiver.received(try message(document(5)))
  await watch.receiver.finishDeliveries()
  expect(watch.shown?.hasReadFailed, true)
  expect(watch.shown?.document == nil, true)
  expect(watch.kept, [])

  watch.disk.isFailing = false
  watch.receiver.refresh()
  await watch.receiver.finishDeliveries()
  expect(watch.shown?.hasReadFailed, false)
  expect(watch.shown?.document?.revision, 5)
  expect(watch.kept, [5])
}

await test("an activation that fails ends the background task, and is asked again at the next") {
  let watch = Watch()
  watch.session.isActivated = false
  watch.receiver.refresh()
  watch.receiver.refresh()
  expect(watch.session.activations, 1)
  let first = BackgroundTask(watch)
  expect(try await first.isOver(after: 200), false)
  watch.receiver.activationFailed()
  expect(try await first.isOver(after: 200), true)

  let second = BackgroundTask(watch)
  expect(try await second.isOver(after: 200), false)
  expect(watch.session.activations, 2)
  watch.session.isActivated = true
  watch.session.receivedApplicationContext = try message(document(3))
  watch.receiver.activated()
  expect(try await second.isOver(after: 200), true)
  expect(watch.kept, [3])
}

await test("the background task stops when its time is over, also during a slow write") {
  for isWriting in [false, true] {
    let watch = Watch()
    watch.session.hasContentPending = !isWriting
    if isWriting { watch.disk.holdWrites() }
    watch.receiver.received(try message(document(1)))
    let task = BackgroundTask(watch)
    expect(try await task.isOver(after: 100), false)
    task.expire()
    expect(try await task.isOver(after: 100), true)
    if isWriting { watch.disk.letWrite() }
    watch.session.hasContentPending = false
    await watch.receiver.finishDeliveries()
  }
}

await test("two answers never have the same instant, even when the clock goes back") {
  var clock = Date(timeIntervalSince1970: 1_797_000_000.001)
  let watch = Watch(now: { clock })
  for _ in 1...500 { watch.receiver.refresh() }
  await watch.receiver.finishDeliveries()
  clock -= 3600
  watch.receiver.refresh()
  await watch.receiver.finishDeliveries()
  let sentAt = watch.session.answers.compactMap { $0["sentAt"] as? Int64 }
  expect(sentAt, (0...500).map { 1_797_000_000_001 + $0 })
}

await test("nothing is sent before the session is active") {
  let watch = Watch()
  watch.session.isActivated = false
  watch.receiver.refresh()
  try await Task.sleep(for: .milliseconds(100))
  expect(watch.session.answers.isEmpty, true)
}

await test("the iPhone reads the steps of a test build, and a store build sends none") {
  let folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
  try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
  defer { try? FileManager.default.removeItem(at: folder) }
  let watch = Watch(steps: [StepLog(folder.appendingPathComponent("app.json"))])
  watch.receiver.received(try message(document(8)))
  await watch.receiver.finishDeliveries()
  let answer = watch.session.answers[0]
  expect(WatchEnvelope.isOurs(answer), true)
  let steps = try JSONDecoder().decode(
    [WatchStep].self, from: Data((WatchEnvelope.open(answer) ?? "").utf8))
  expect(steps.map(\.name), ["document received", "document stored"])
  expect(steps.last?.revision, 8)

  // The arrival has its own instant and its own revision, also for a document that is refused.
  var clock = Date(timeIntervalSince1970: 100)
  let log = StepLog(folder.appendingPathComponent("arrivals.json"))
  let late = Watch(steps: [log], now: { clock })
  late.disk.holdWrites()
  late.receiver.received(try message(document(8)))
  try await Task.sleep(for: .milliseconds(100))
  clock += 1
  late.receiver.received(try message(document(7)))
  clock += 1
  late.disk.letWrite()
  await late.receiver.finishDeliveries()
  let received = log.steps.filter { $0.name == "document received" }
  expect(received.map(\.revision), [8, 7])
  expect(received.map(\.at), [100_000, 101_000])

  let store = Watch()
  store.receiver.received(try message(document(8)))
  await store.receiver.finishDeliveries()
  expect(Set(store.session.answers[0].keys), ["kept", "sentAt"])
}

print("\(passed) tests of the receiver passed")
