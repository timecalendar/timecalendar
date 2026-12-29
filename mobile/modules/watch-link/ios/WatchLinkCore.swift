import Foundation

/// What the link needs from `WCSession`. The tests give a false one.
protocol WatchSession: AnyObject {
  var isActivated: Bool { get }
  var isPaired: Bool { get }
  var isWatchAppInstalled: Bool { get }
  var isComplicationEnabled: Bool { get }
  var isReachable: Bool { get }
  var remainingComplicationUserInfoTransfers: Int { get }
  var receivedApplicationContext: [String: Any] { get }
  var waitingTransfers: [WatchTransfer] { get }

  func activate()
  func updateApplicationContext(_ message: [String: Any]) throws
  func sendMessage(_ message: [String: Any], onFailure: @escaping (Error) -> Void)
  func wakeFace(_ message: [String: Any])
}

/// Something given to the system that did not leave yet.
protocol WatchTransfer {
  var userInfo: [String: Any] { get }
  func cancel()
}

struct WatchState: Equatable {
  /// False while iOS has not said yet which watch there is.
  var isSettled = false
  var isPaired = false
  var isAppInstalled = false
  var isWidgetOnFace = false
  var isReachable = false
  /// The revision of the document that this watch holds, as far as it said.
  var keptRevision: Int64?

  /// What JavaScript receives.
  var body: [String: Any] {
    [
      "isSettled": isSettled,
      "isPaired": isPaired,
      "isAppInstalled": isAppInstalled,
      "isWidgetOnFace": isWidgetOnFace,
      "isReachable": isReachable,
      "keptRevision": keptRevision.map { Double($0) as Any } ?? NSNull()
    ]
  }
}

struct WatchSendFailure: Equatable {
  enum Step: String {
    case activation, compression, context, message, face
  }

  let step: Step
  /// The domain and the number of the error, never its text.
  let code: String

  init(_ step: Step, _ error: Error) {
    let error = error as NSError
    self.step = step
    self.code = "\(error.domain) \(error.code)"
  }
}

struct WatchSendResult: Equatable {
  enum Status: String {
    case noWatch, tooLarge, waiting, sent, failed
  }

  var status: Status
  /// The size once compressed.
  var bytes = 0
  var sentBy: [WatchSendFailure.Step] = []
  var failures: [WatchSendFailure] = []
}

protocol WatchLinkListener: AnyObject {
  func watchStateChanged(_ state: WatchState)
  func watchSendFailed(_ failure: WatchSendFailure)
  func watchStepsArrived(_ steps: String)
}

/// The rules of the link with the watch: when a document can leave, and by which way.
/// It has no lock: `PhoneWatchLink` makes every call on one queue.
final class WatchLinkCore {
  /// The system refuses a message above 64 KB, wrapping included.
  static let maximumBytes = 60 * 1024

  weak var listener: WatchLinkListener?

  /// Nil when there is no watch to talk to: on an iPad, or in a build without the watch app.
  private let session: WatchSession?
  private let isTestBuild: () -> Bool
  private let now: () -> Date
  private var lastSentAt: Int64 = 0
  private var activationFailed = false
  private var lastState = WatchState()
  /// The newest document given before the session was ready.
  private var waiting: (data: Data, wakesFace: Bool)?
  /// The folder that iOS gives for the active watch alone. Nil without one.
  private var folder: URL?
  /// What the active watch holds. The file in its folder only brings it back at the next
  /// start, so a file that cannot be written hides nothing.
  private var keptRevision: Int64?

  init(
    session: WatchSession?,
    isTestBuild: @escaping () -> Bool,
    now: @escaping () -> Date = Date.init
  ) {
    self.session = session
    self.isTestBuild = isTestBuild
    self.now = now
  }

  // MARK: - Asked by the app

  func start() {
    session?.activate()
  }

  func currentState() -> WatchState {
    retryActivation()
    return readState()
  }

  func faceUpdatesLeft() -> Int {
    guard let session, session.isActivated else { return 0 }
    return session.remainingComplicationUserInfoTransfers
  }

  func send(_ document: String, wakesFace: Bool) -> WatchSendResult {
    guard let session, !session.isActivated || readState().isAppInstalled else {
      return WatchSendResult(status: .noWatch)
    }
    let data: Data
    do {
      data = try WatchEnvelope.compress(document)
    } catch {
      return WatchSendResult(status: .failed, failures: [WatchSendFailure(.compression, error)])
    }
    guard data.count <= Self.maximumBytes else {
      return WatchSendResult(status: .tooLarge, bytes: data.count)
    }
    // This one replaces a document that waits. The face still has to be told.
    let wakesFace = wakesFace || waiting?.wakesFace == true
    waiting = nil
    guard session.isActivated else {
      waiting = (data, wakesFace)
      retryActivation()
      return WatchSendResult(status: .waiting, bytes: data.count)
    }
    return deliver(data, wakesFace: wakesFace, by: session)
  }

  /// The last steps that the watch recorded, also when they came before the app asked.
  func receivedSteps() -> String? {
    guard let session, session.isActivated, isTestBuild() else { return nil }
    return WatchEnvelope.open(session.receivedApplicationContext)
  }

  // MARK: - Told by the session

  // The folder is the one of the moment when the session spoke. Read later, it could be
  // the folder of another watch, or undefined.

  func activationEnded(_ error: Error?, folder: URL?) {
    guard let session else { return }
    follow(folder)
    activationFailed = !session.isActivated && error != nil
    if let error, activationFailed, waiting != nil {
      listener?.watchSendFailed(WatchSendFailure(.activation, error))
    }
    tellState()
    guard session.isActivated, let document = waiting else { return }
    waiting = nil
    guard readState().isAppInstalled else { return }
    let result = deliver(document.data, wakesFace: document.wakesFace, by: session)
    // Its caller was told "waiting" and is gone.
    result.failures.forEach { listener?.watchSendFailed($0) }
  }

  /// The student changed watch: the next one needs an activation of its own.
  func deactivated() {
    follow(nil)
    tellState()
    session?.activate()
  }

  func stateChanged(folder: URL?) {
    follow(folder)
    // The app was taken off this watch, with all it held.
    if let session, session.isActivated, !readState().isAppInstalled { keptRevision = nil }
    tellState()
  }

  func sendFailed(_ step: WatchSendFailure.Step, _ error: Error) {
    listener?.watchSendFailed(WatchSendFailure(step, error))
  }

  func received(_ message: [String: Any], folder: URL?) {
    if let folder {
      let revision = WatchEnvelope.keptRevision(message)
      // This one can come from the watch before.
      if folder.path == self.folder?.path { keptRevision = revision }
      Self.store(revision, in: folder)
    }
    tellState()
    guard message["data"] != nil, isTestBuild(), let steps = WatchEnvelope.open(message) else { return }
    listener?.watchStepsArrived(steps)
  }

  // MARK: - Rules

  /// The other answers of a session mean nothing before it is activated.
  private func readState() -> WatchState {
    guard let session else { return WatchState(isSettled: true) }
    guard session.isActivated else { return WatchState(isSettled: activationFailed) }
    let isAppInstalled = session.isPaired && session.isWatchAppInstalled
    return WatchState(
      isSettled: true,
      isPaired: session.isPaired,
      isAppInstalled: isAppInstalled,
      isWidgetOnFace: isAppInstalled && session.isComplicationEnabled,
      isReachable: isAppInstalled && session.isReachable,
      keptRevision: isAppInstalled ? keptRevision : nil
    )
  }

  private func tellState() {
    let state = readState()
    guard state != lastState else { return }
    lastState = state
    listener?.watchStateChanged(state)
  }

  private func follow(_ folder: URL?) {
    // By path: the same folder can come with or without a slash at its end.
    guard folder?.path != self.folder?.path else { return }
    self.folder = folder
    keptRevision = folder.flatMap(Self.storedRevision)
  }

  private static func revisionFile(in folder: URL) -> URL {
    folder.appendingPathComponent("watch-link-kept-revision")
  }

  private static func storedRevision(in folder: URL) -> Int64? {
    (try? String(contentsOf: revisionFile(in: folder), encoding: .utf8))
      .flatMap { Int64($0) }
      .flatMap(WatchEnvelope.validRevision)
  }

  private static func store(_ revision: Int64?, in folder: URL) {
    let file = revisionFile(in: folder)
    guard let revision else {
      try? FileManager.default.removeItem(at: file)
      return
    }
    try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
    try? String(revision).write(to: file, atomically: true, encoding: .utf8)
  }

  private func retryActivation() {
    if activationFailed { session?.activate() }
  }

  /// Never twice the same, also when the clock stands still or goes back.
  private func nextSentAt() -> Int64 {
    lastSentAt = max(Int64(now().timeIntervalSince1970 * 1000), lastSentAt + 1)
    return lastSentAt
  }

  /// One way that fails does not stop the others.
  private func deliver(_ data: Data, wakesFace: Bool, by session: WatchSession) -> WatchSendResult {
    let message = WatchEnvelope.pack(data, sentAt: nextSentAt())
    let state = readState()
    var result = WatchSendResult(status: .sent, bytes: data.count)

    do {
      try session.updateApplicationContext(message)
      result.sentBy.append(.context)
    } catch {
      result.failures.append(WatchSendFailure(.context, error))
    }
    if state.isReachable {
      session.sendMessage(message) { [weak self] error in self?.sendFailed(.message, error) }
      result.sentBy.append(.message)
    }
    // Without budget the system would put it in a slow queue, after older documents.
    if wakesFace, state.isWidgetOnFace, faceUpdatesLeft() > 0 {
      // Only the newest document matters to a watch that comes back.
      session.waitingTransfers.filter { WatchEnvelope.isOurs($0.userInfo) }.forEach { $0.cancel() }
      session.wakeFace(message)
      result.sentBy.append(.face)
    }
    if result.sentBy.isEmpty { result.status = .failed }
    return result
  }
}
