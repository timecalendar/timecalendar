import Foundation
import WatchCore

/// The part of `WCSession` that the receiver needs, so that it is tested without a watch.
protocol PhoneSession: AnyObject {
  var isActivated: Bool { get }
  var hasContentPending: Bool { get }
  var receivedApplicationContext: [String: Any] { get }
  func activate()
  func updateApplicationContext(_ context: [String: Any]) throws
}

/// Takes the documents of the iPhone and stores the newest. Everything goes through one queue, so
/// there is one writer.
final class PhoneReceiver: @unchecked Sendable {
  private let queue = DispatchQueue(label: "timecalendar.phone-receiver", qos: .userInitiated)
  private let session: PhoneSession?
  private let keeper: DocumentKeeper
  private let steps: [StepLog]
  private let onHolding: (DocumentKeeper.Holding) -> Void
  private let redrawFace: () -> Void
  private let now: () -> Date
  private var lastSentAt: Int64 = 0

  private enum Activation { case notAsked, asked, over, failed }
  private let lock = NSLock()
  private var activation = Activation.notAsked
  /// What the queue has not finished.
  private var unfinished = 0

  /// `onHolding` is called on the queue of the receiver.
  init(
    session: PhoneSession?, keeper: DocumentKeeper, steps: [StepLog] = [.app, .widget],
    onHolding: @escaping (DocumentKeeper.Holding) -> Void, redrawFace: @escaping () -> Void,
    now: @escaping () -> Date = { Date() }
  ) {
    self.session = session
    self.keeper = keeper
    self.steps = steps
    self.onHolding = onHolding
    self.redrawFace = redrawFace
    self.now = now
  }

  /// At the start, and each time that the app opens.
  func refresh() {
    activate()
    inOrder { [self] in
      finish(fileChanged: keeper.refresh())
      answer()
    }
  }

  /// What waits comes only to an active session. One that failed is asked again at the next
  /// occasion: the app opens, or the system starts it for a delivery.
  private func activate() {
    guard let session, !session.isActivated else { return }
    let mustAsk = lock.withLock {
      defer { activation = .asked }
      return activation != .asked
    }
    if mustAsk { session.activate() }
  }

  func activationFailed() {
    lock.withLock { activation = .failed }
  }

  /// The last context may not have been stored: it arrived before the first unlock, or the disk
  /// was full.
  func activated() {
    inOrder { [self] in
      if let context = session?.receivedApplicationContext,
        let document = PhoneMessage.document(in: context)
      {
        store(document)
      }
      answer()
    }
    // After the last context is counted: the background task looks at both.
    lock.withLock { activation = .over }
  }

  /// By any of the three ways. The same document can come by each of them.
  func received(_ message: [String: Any]) {
    let arrival = now()
    inOrder { [self] in
      if let document = PhoneMessage.document(in: message) {
        // Its own revision: the watch may refuse it, and the queue may be late.
        steps.first?.record(
          "document received", revision: Reading.revision(of: document), at: arrival)
        store(document)
      }
      answer()
    }
  }

  /// The background task of WatchConnectivity ends when this returns: nothing is on its way any
  /// more, and what arrived is stored. The system cancels it when its time is over.
  func finishDeliveries() async {
    guard let session else { return }
    activate()
    while !isFinished(session) {
      do { try await Task.sleep(for: .milliseconds(50)) } catch { return }
    }
  }

  /// The session is active a moment before `activated`, so that is not enough. After a failure,
  /// nothing can come. The queue is looked at on both sides of what is on its way: a delivery can
  /// arrive during a slow write, and between the two answers.
  private func isFinished(_ session: PhoneSession) -> Bool {
    guard isQueueEmpty else { return false }
    switch lock.withLock({ activation }) {
    case .asked: return false
    case .failed: return true
    case .notAsked, .over:
      return session.isActivated && !session.hasContentPending && isQueueEmpty
    }
  }

  private var isQueueEmpty: Bool { lock.withLock { unfinished == 0 } }

  private func inOrder(_ work: @escaping () -> Void) {
    lock.withLock { unfinished += 1 }
    queue.async { [self] in
      work()
      lock.withLock { unfinished -= 1 }
    }
  }

  private func store(_ document: Data) {
    finish(fileChanged: keeper.receive(document))
  }

  private func finish(fileChanged: Bool) {
    onHolding(keeper.holding)
    guard fileChanged else { return }
    if case .revision(let revision) = keeper.kept {
      steps.first?.record("document stored", revision: revision, at: now())
    }
    redrawFace()
  }

  /// Also for a document that was refused: an iPhone that was installed again knows nothing of
  /// what the watch holds.
  private func answer() {
    guard let session, session.isActivated else { return }
    // Two equal contexts are sent once.
    let sentAt = max(Int64((now().timeIntervalSince1970 * 1000).rounded()), lastSentAt + 1)
    guard
      let answer = PhoneMessage.answer(keeper.kept, steps: StepLog.text(steps), sentAt: sentAt)
    else { return }
    lastSentAt = sentAt
    // One that does not leave is replaced by the next one.
    try? session.updateApplicationContext(answer)
  }
}
