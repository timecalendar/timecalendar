import Foundation

// The rules of the link with a false session, without a watch. ci-watch-link.yml runs it:
//   swiftc ios/Watch{Build,Envelope,LinkCore}.swift tests/main.swift -o /tmp/t && /tmp/t

func newFolder() -> URL {
  FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
}

final class FalseSession: WatchSession {
  var isActivated = true
  var isPaired = true
  var isWatchAppInstalled = true
  var isComplicationEnabled = true
  var isReachable = true
  var remainingComplicationUserInfoTransfers = 50
  var receivedApplicationContext: [String: Any] = [:]
  var waitingTransfers: [WatchTransfer] = []
  /// What iOS gives for the active watch, when the session speaks.
  var folder: URL? = newFolder()

  var activations = 0
  var contexts: [[String: Any]] = []
  var messages: [[String: Any]] = []
  var faces: [[String: Any]] = []
  var contextError: Error?
  var failMessage: ((Error) -> Void)?

  var sendings: [Int] { [contexts.count, messages.count, faces.count] }

  func activate() { activations += 1 }
  func updateApplicationContext(_ message: [String: Any]) throws {
    if let contextError { throw contextError }
    contexts.append(message)
  }
  func sendMessage(_ message: [String: Any], onFailure: @escaping (Error) -> Void) {
    messages.append(message)
    failMessage = onFailure
  }
  func wakeFace(_ message: [String: Any]) { faces.append(message) }
}

final class FalseTransfer: WatchTransfer {
  let userInfo: [String: Any]
  var isCancelled = false

  init(_ userInfo: [String: Any]) { self.userInfo = userInfo }
  func cancel() { isCancelled = true }
}

final class Listener: WatchLinkListener {
  var states: [WatchState] = []
  var failures: [WatchSendFailure] = []
  var steps: [String] = []

  func watchStateChanged(_ state: WatchState) { states.append(state) }
  func watchSendFailed(_ failure: WatchSendFailure) { failures.append(failure) }
  func watchStepsArrived(_ steps: String) { self.steps.append(steps) }
}

func error(_ code: Int) -> Error {
  NSError(domain: "WCErrorDomain", code: code, userInfo: [NSLocalizedDescriptionKey: "Maths B12"])
}

/// Letters without order, so the compressed size follows the number of letters.
func randomText(_ count: Int) -> String {
  var seed: UInt64 = 42
  let letters = Array("abcdefghijklmnopqrstuvwxyz0123456789éàç\"{}:,")
  return String((0..<count).map { _ -> Character in
    seed = seed &* 6364136223846793005 &+ 1442695040888963407
    return letters[Int(seed >> 33) % letters.count]
  })
}

/// The longest text, by steps of ten letters, that fits in this size.
func randomText(compressedTo bytes: Int) -> String {
  let text = randomText(bytes * 2)
  var fits = 0
  var tooLong = bytes / 5
  while tooLong - fits > 1 {
    let middle = (fits + tooLong) / 2
    let size = try! WatchEnvelope.compress(String(text.prefix(middle * 10))).count
    if size <= bytes { fits = middle } else { tooLong = middle }
  }
  return String(text.prefix(fits * 10))
}

/// The link after a new start of the app, with the same watch.
func restarted(_ session: FalseSession) -> WatchLinkCore {
  let link = WatchLinkCore(session: session, isTestBuild: { true })
  link.activationEnded(nil, folder: session.folder)
  return link
}

var passed = 0
func test(_ name: String, _ body: (FalseSession, WatchLinkCore, Listener) throws -> Void) rethrows {
  let session = FalseSession()
  var clock = 1_000.0
  let link = WatchLinkCore(session: session, isTestBuild: { true }, now: {
    clock += 1
    return Date(timeIntervalSince1970: clock)
  })
  let listener = Listener()
  link.listener = listener
  current = name
  try body(session, link, listener)
  passed += 1
}

var current = ""
func expect<T: Equatable>(_ value: T, _ expected: T, line: UInt = #line) {
  guard value == expected else {
    print("\(current) (line \(line)): got \(value), expected \(expected)")
    exit(1)
  }
}

test("not supported") { _, _, _ in
  let link = WatchLinkCore(session: nil, isTestBuild: { true })
  link.start()
  expect(link.currentState(), WatchState(isSettled: true))
  expect(link.faceUpdatesLeft(), 0)
  expect(link.send("a", wakesFace: true), WatchSendResult(status: .noWatch))
  expect(link.receivedSteps(), nil)
}

test("every way, with the same bytes") { session, link, _ in
  let result = link.send("Maths", wakesFace: true)
  expect(result.status, .sent)
  expect(result.sentBy, [.context, .message, .face])
  expect(result.failures, [])
  for message in session.contexts + session.messages + session.faces {
    expect(WatchEnvelope.open(message), "Maths")
    expect((message["data"] as? Data)?.count, result.bytes)
  }
}

test("the same document twice is two contexts, or the system drops the second") { session, link, _ in
  _ = link.send("Maths", wakesFace: false)
  _ = link.send("Maths", wakesFace: false)
  expect(NSDictionary(dictionary: session.contexts[0]).isEqual(to: session.contexts[1]), false)
  expect(session.contexts[0]["data"] as? Data, session.contexts[1]["data"] as? Data)
}

for (name, remove) in [
  ("no watch", { (session: FalseSession) in session.isPaired = false }),
  ("no app on the watch", { (session: FalseSession) in session.isWatchAppInstalled = false })
] {
  test(name) { session, link, listener in
    remove(session)
    expect(link.send("Maths", wakesFace: true), WatchSendResult(status: .noWatch))
    expect(session.sendings, [0, 0, 0])
    expect(link.currentState().isAppInstalled, false)
    expect(link.currentState().isWidgetOnFace, false)
    expect(link.currentState().isReachable, false)
    expect(listener.failures, [])
  }
}

test("not reachable") { session, link, _ in
  session.isReachable = false
  expect(link.send("Maths", wakesFace: true).sentBy, [.context, .face])
  expect(session.sendings, [1, 0, 1])
}

test("the face is woken only when asked, with our widget and some budget") { session, link, _ in
  expect(link.send("Maths", wakesFace: false).sentBy, [.context, .message])
  session.remainingComplicationUserInfoTransfers = 0
  expect(link.send("Maths", wakesFace: true).sentBy, [.context, .message])
  session.remainingComplicationUserInfoTransfers = 1
  session.isComplicationEnabled = false
  expect(link.send("Maths", wakesFace: true).sentBy, [.context, .message])
  expect(session.faces.count, 0)
}

test("before the activation, only the newest document waits") { session, link, listener in
  session.isActivated = false
  link.start()
  expect(session.activations, 1)
  expect(link.currentState(), WatchState())
  expect(link.faceUpdatesLeft(), 0)
  expect(link.receivedSteps(), nil)
  expect(link.send("old", wakesFace: true).status, .waiting)
  expect(link.send("new", wakesFace: false).status, .waiting)
  expect(session.sendings, [0, 0, 0])

  session.isActivated = true
  link.activationEnded(nil, folder: session.folder)
  // The old one had to wake the face, so the new one does.
  expect(session.sendings, [1, 1, 1])
  expect(WatchEnvelope.open(session.contexts[0]), "new")
  expect(listener.states.map(\.isAppInstalled), [true])
  expect(session.activations, 1)

  link.activationEnded(nil, folder: session.folder)
  expect(session.sendings, [1, 1, 1])
}

test("a document that waited never follows a newer one") { session, link, _ in
  session.isActivated = false
  _ = link.send("old", wakesFace: true)
  session.isActivated = true
  expect(link.send("new", wakesFace: false).sentBy, [.context, .message, .face])
  link.activationEnded(nil, folder: session.folder)
  expect(session.contexts.map { WatchEnvelope.open($0) }, ["new"])
}

test("a document that waited is forgotten without a watch") { session, link, listener in
  session.isActivated = false
  _ = link.send("Maths", wakesFace: true)
  session.isActivated = true
  session.isPaired = false
  link.activationEnded(nil, folder: session.folder)
  session.isPaired = true
  link.stateChanged(folder: session.folder)
  link.activationEnded(nil, folder: session.folder)
  expect(session.sendings, [0, 0, 0])
  expect(listener.failures, [])
}

test("an activation that fails says no watch, and is tried again") { session, link, listener in
  session.isActivated = false
  link.start()
  link.activationEnded(error(7004), folder: nil)
  expect(listener.states, [WatchState(isSettled: true)])
  // Nothing was lost: no error for the many students without a watch.
  expect(listener.failures, [])
  expect(link.currentState(), WatchState(isSettled: true))
  expect(session.activations, 2)

  expect(link.send("Maths", wakesFace: false).status, .waiting)
  expect(session.activations, 3)
  link.activationEnded(error(7004), folder: nil)
  expect(listener.failures, [WatchSendFailure(.activation, error(7004))])
  expect(listener.states.count, 1)

  session.isActivated = true
  link.activationEnded(nil, folder: session.folder)
  expect(session.sendings, [1, 1, 0])
  _ = link.currentState()
  expect(session.activations, 3)
}

test("another watch") { session, link, listener in
  link.stateChanged(folder: session.folder)
  session.isActivated = false
  link.stateChanged(folder: session.folder)
  expect(link.send("Maths", wakesFace: false).status, .waiting)
  // Not before the first session is closed.
  expect(session.activations, 0)
  link.deactivated()
  expect(session.activations, 1)
  session.isActivated = true
  link.activationEnded(nil, folder: session.folder)
  expect(session.sendings, [1, 1, 0])
  expect(listener.states.map(\.isSettled), [true, false, true])
}

test("one event for each change, none without a change") { session, link, listener in
  link.stateChanged(folder: session.folder)
  link.stateChanged(folder: session.folder)
  session.isReachable = false
  link.stateChanged(folder: session.folder)
  session.isComplicationEnabled = false
  link.stateChanged(folder: session.folder)
  session.isWatchAppInstalled = false
  link.stateChanged(folder: session.folder)
  session.isPaired = false
  link.stateChanged(folder: session.folder)
  session.remainingComplicationUserInfoTransfers = 3
  link.stateChanged(folder: session.folder)
  expect(listener.states, [
    WatchState(isSettled: true, isPaired: true, isAppInstalled: true, isWidgetOnFace: true, isReachable: true),
    WatchState(isSettled: true, isPaired: true, isAppInstalled: true, isWidgetOnFace: true),
    WatchState(isSettled: true, isPaired: true, isAppInstalled: true),
    WatchState(isSettled: true, isPaired: true),
    WatchState(isSettled: true)
  ])
}

test("a failure of each way does not stop the others") { session, link, listener in
  session.contextError = error(7006)
  let result = link.send("Maths", wakesFace: true)
  expect(result.status, .sent)
  expect(result.sentBy, [.message, .face])
  expect(result.failures, [WatchSendFailure(.context, error(7006))])
  // The number alone: the text of an error could hold a class.
  expect(result.failures[0].code, "WCErrorDomain 7006")

  session.failMessage?(error(7007))
  link.sendFailed(.face, error(7014))
  expect(listener.failures.map(\.step), [.message, .face])

  session.isReachable = false
  expect(link.send("Maths", wakesFace: false).status, .failed)
}

test("a late failure of a document that waited is told by an event") { session, link, listener in
  session.isActivated = false
  _ = link.send("Maths", wakesFace: false)
  session.isActivated = true
  session.contextError = error(7006)
  link.activationEnded(nil, folder: session.folder)
  expect(listener.failures, [WatchSendFailure(.context, error(7006))])
}

test("a document above the limit does not leave, and says its size") { session, link, _ in
  let text = randomText(200_000)
  let bytes = try! WatchEnvelope.compress(text).count
  expect(bytes > WatchLinkCore.maximumBytes, true)
  expect(link.send(text, wakesFace: true), WatchSendResult(status: .tooLarge, bytes: bytes))
  expect(session.sendings, [0, 0, 0])
}

test("the bytes that arrive are the bytes that were given") { session, link, _ in
  // The three sizes of the ticket, once compressed.
  for kilobytes in [1, 30, 60] {
    let text = randomText(compressedTo: kilobytes * 1024)
    let result = link.send(text, wakesFace: true)
    expect(result.status, .sent)
    expect(result.bytes > kilobytes * 1000 && result.bytes <= kilobytes * 1024, true)
    for message in [session.contexts.last!, session.messages.last!, session.faces.last!] {
      // What the system does between the two devices.
      let wire = try! PropertyListSerialization.data(fromPropertyList: message, format: .binary, options: 0)
      expect(wire.count < 65_536, true)
      let arrived = try! PropertyListSerialization.propertyList(from: wire, format: nil) as! [String: Any]
      expect(WatchEnvelope.open(arrived), text)
    }
  }
}

test("a text compressed elsewhere is read: raw DEFLATE, without a header") { _, _, _ in
  // node -p 'zlib.deflateRawSync("Maths, Maths, Maths é").toString("base64")'
  let data = Data(base64Encoded: "800sySjWUfBFohQOrwQA")!
  expect(WatchEnvelope.open(["format": 1, "data": data, "sentAt": 0]), "Maths, Maths, Maths é")
}

test("the steps of the watch, before and after the app asks") { session, link, listener in
  expect(link.receivedSteps(), nil)
  let message = WatchEnvelope.pack(try! WatchEnvelope.compress("stored"), sentAt: 1)
  session.receivedApplicationContext = message
  expect(link.receivedSteps(), "stored")
  link.received(message, folder: session.folder)
  expect(listener.steps, ["stored"])
}

test("something else than our format is left alone") { session, link, listener in
  let data = try! WatchEnvelope.compress("stored")
  for message in [[:], ["format": 2, "data": data], ["format": 1], ["format": 1, "data": Data([1, 2, 3])]] as [[String: Any]] {
    session.receivedApplicationContext = message
    expect(link.receivedSteps(), nil)
    link.received(message, folder: session.folder)
  }
  expect(listener.steps, [])
}

test("the revision that the watch holds, without any step") { session, link, listener in
  link.stateChanged(folder: session.folder)
  expect(link.currentState().keptRevision, nil)
  link.received(["kept": Int64(1_798_000_000_000)], folder: session.folder)
  expect(link.currentState().keptRevision, 1_798_000_000_000)
  link.received(["kept": Int64(1_798_000_000_000), "sentAt": 2], folder: session.folder)
  link.received(["kept": Int64(1_798_000_000_001)], folder: session.folder)
  link.received(["sentAt": 3], folder: session.folder)
  expect(listener.states.map(\.keptRevision), [nil, 1_798_000_000_000, 1_798_000_000_001, nil])
  expect(listener.steps, [])
}

test("the revision comes with the steps too, and after a new start of the app") { session, link, listener in
  link.activationEnded(nil, folder: session.folder)
  var message = WatchEnvelope.pack(try! WatchEnvelope.compress("stored"), sentAt: 1)
  message["kept"] = Int64(7)
  link.received(message, folder: session.folder)
  expect(listener.steps, ["stored"])
  expect(restarted(session).currentState().keptRevision, 7)
}

test("the same folder with a slash at its end is the same watch") { session, link, _ in
  link.activationEnded(nil, folder: session.folder)
  let withSlash = URL(fileURLWithPath: session.folder!.path, isDirectory: true)
  link.received(["kept": Int64(7)], folder: withSlash)
  expect(link.currentState().keptRevision, 7)
}

test("another watch never gets the revision of the one before") { session, link, listener in
  let first = session.folder
  link.activationEnded(nil, folder: first)
  link.received(["kept": Int64(7)], folder: first)
  session.isActivated = false
  link.stateChanged(folder: first)
  expect(link.currentState().keptRevision, nil)
  link.deactivated()
  session.isActivated = true
  // Activated, and not told yet.
  expect(link.currentState().keptRevision, nil)
  session.folder = newFolder()
  link.activationEnded(nil, folder: session.folder)
  expect(link.currentState().keptRevision, nil)
  link.received(["kept": Int64(3)], folder: session.folder)
  expect(listener.states.map(\.keptRevision), [nil, 7, nil, nil, 3])
  link.activationEnded(nil, folder: first)
  expect(link.currentState().keptRevision, 7)
}

test("a context of the watch before, handled late, stays with that watch") { session, link, _ in
  let first = session.folder
  link.activationEnded(nil, folder: first)
  session.isActivated = false
  link.deactivated()
  // The folder of the session is already the one of the next watch.
  session.folder = newFolder()
  link.received(["kept": Int64(7)], folder: first)
  session.isActivated = true
  link.activationEnded(nil, folder: session.folder)
  expect(link.currentState().keptRevision, nil)
  link.received(["kept": Int64(8)], folder: first)
  expect(link.currentState().keptRevision, nil)
  // Apple gives no folder for a session that is not activated.
  link.received(["kept": Int64(9)], folder: nil)
  expect(link.currentState().keptRevision, nil)
  expect(restarted(session).currentState().keptRevision, nil)
}

test("a file that cannot be written or removed hides nothing") { session, link, listener in
  link.activationEnded(nil, folder: session.folder)
  link.received(["kept": Int64(7)], folder: session.folder)
  let folder = session.folder!.path
  try! FileManager.default.setAttributes([.posixPermissions: 0o500], ofItemAtPath: folder)
  link.received(["kept": Int64(8)], folder: session.folder)
  expect(link.currentState().keptRevision, 8)
  // The folder really refused: the next start still finds the one before.
  expect(restarted(session).currentState().keptRevision, 7)
  link.received(["sentAt": 1], folder: session.folder)
  expect(link.currentState().keptRevision, nil)
  link.stateChanged(folder: session.folder)
  expect(link.currentState().keptRevision, nil)
  expect(restarted(session).currentState().keptRevision, 7)
  expect(listener.states.map(\.keptRevision), [nil, 7, 8, nil])
  try! FileManager.default.setAttributes([.posixPermissions: 0o700], ofItemAtPath: folder)
}

test("a file with something else than a revision gives none") { session, _, _ in
  try! FileManager.default.createDirectory(at: session.folder!, withIntermediateDirectories: true)
  let file = session.folder!.appendingPathComponent("watch-link-kept-revision")
  for (text, revision) in [("7", 7), ("-1", nil), ("0", nil), ("9007199254740992", nil), ("a", nil)] as [(String, Int64?)] {
    try! text.write(to: file, atomically: true, encoding: .utf8)
    expect(restarted(session).currentState().keptRevision, revision)
  }
}

test("no revision without a watch or without the app on it") { session, link, _ in
  link.activationEnded(nil, folder: session.folder)
  link.received(["kept": Int64(7)], folder: session.folder)
  session.isWatchAppInstalled = false
  expect(link.currentState().keptRevision, nil)
  link.stateChanged(folder: session.folder)
  // Installed again, it holds nothing.
  session.isWatchAppInstalled = true
  link.stateChanged(folder: session.folder)
  expect(link.currentState().keptRevision, nil)
  link.received(["kept": Int64(7)], folder: session.folder)
  session.isPaired = false
  link.stateChanged(folder: nil)
  session.isPaired = true
  expect(link.currentState().keptRevision, nil)
}

test("a revision that JavaScript cannot hold is no revision") { session, link, _ in
  link.activationEnded(nil, folder: session.folder)
  let largest: Int64 = 9_007_199_254_740_991
  expect(link.currentState().body["keptRevision"] is NSNull, true)
  link.received(["kept": largest], folder: session.folder)
  expect(link.currentState().keptRevision, largest)
  expect(link.currentState().body["keptRevision"] as? Double, 9_007_199_254_740_991)
  for wrong in [largest + 1, Int64(0), Int64(-1), 1.5, Double.nan, Double.infinity, true, "7", Data()] as [Any] {
    link.received(["kept": Int64(5)], folder: session.folder)
    link.received(["kept": wrong], folder: session.folder)
    expect(link.currentState().keptRevision, nil)
  }
}

test("a build for students never unpacks what the watch sends") { session, _, listener in
  let link = WatchLinkCore(session: session, isTestBuild: { false })
  link.listener = listener
  link.activationEnded(nil, folder: session.folder)
  var message = WatchEnvelope.pack(try! WatchEnvelope.compress("stored"), sentAt: 1)
  message["kept"] = Int64(7)
  session.receivedApplicationContext = message
  link.received(message, folder: session.folder)
  expect(listener.steps, [])
  expect(link.receivedSteps(), nil)
  expect(link.currentState().keptRevision, 7)
}

test("the build is read only when the watch gives steps") { session, _, _ in
  var reads = 0
  let link = WatchLinkCore(session: session, isTestBuild: { reads += 1; return true })
  link.activationEnded(nil, folder: session.folder)
  link.received(["kept": Int64(7), "sentAt": 1], folder: session.folder)
  expect(reads, 0)
}

test("which builds are for tests") { _, _, _ in
  func isForTests(_ json: String) -> Bool { WatchBuild.isForTests(config: Data(json.utf8)) }
  for capability in ["development", "preview"] {
    expect(isForTests(#"{"extra":{"backendEnvironmentCapability":"\#(capability)"}}"#), true)
  }
  for json in [
    #"{"extra":{"backendEnvironmentCapability":"production"}}"#,
    #"{"extra":{"backendEnvironmentCapability":true}}"#, #"{"extra":{}}"#, "{}", "[]", ""
  ] {
    expect(isForTests(json), false)
  }
  expect(WatchBuild.isForTests(config: nil), false)
}

test("a text is unpacked up to the limit, and not above") { session, link, listener in
  let limit = WatchEnvelope.maximumTextBytes
  func message(_ size: Int) -> [String: Any] {
    let data = try! WatchEnvelope.compress(String(repeating: "a", count: size))
    expect(data.count <= WatchLinkCore.maximumBytes, true)
    return ["format": 1, "data": data, "sentAt": 1]
  }
  expect(WatchEnvelope.open(message(limit))?.count, limit)
  for size in [limit + 1, 40_000_000] {
    session.receivedApplicationContext = message(size)
    expect(link.receivedSteps(), nil)
    link.received(message(size), folder: session.folder)
  }
  expect(listener.steps, [])
}

test("bytes that are not UTF-8 are no text") { _, _, _ in
  let data = try! (Data([0x4D, 0xFF, 0xFE]) as NSData).compressed(using: .zlib) as Data
  expect(WatchEnvelope.open(["format": 1, "data": data]), nil)
}

test("no two sendings have the same time, also when the clock stands still or goes back") { session, _, _ in
  var clock = 5.0
  let link = WatchLinkCore(session: session, isTestBuild: { true }, now: { Date(timeIntervalSince1970: clock) })
  for second in [5.0, 5, 5, 5.001, 4, 6] {
    clock = second
    _ = link.send("Maths", wakesFace: false)
  }
  expect(session.contexts.map { $0["sentAt"] as? Int64 }, [5000, 5001, 5002, 5003, 5004, 6000])
}

test("a new face replaces only what this module had waiting") { session, link, _ in
  let ours = FalseTransfer(WatchEnvelope.pack(try! WatchEnvelope.compress("old"), sentAt: 1))
  let others = [[:], ["data": Data()], ["format": 1], ["format": 2, "data": Data(), "sentAt": 1]].map(FalseTransfer.init)
  session.waitingTransfers = [ours] + others
  _ = link.send("Maths", wakesFace: false)
  expect(ours.isCancelled, false)
  _ = link.send("Maths", wakesFace: true)
  expect(ours.isCancelled, true)
  expect(others.map(\.isCancelled), [false, false, false, false])
}

print("\(passed) tests of the watch link passed")
