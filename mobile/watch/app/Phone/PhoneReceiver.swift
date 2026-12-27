import Foundation
import WatchCore

/// The part of `WCSession` that the receiver needs, so that it is tested without a watch.
protocol PhoneSession: AnyObject {
  var isActivated: Bool { get }
  var hasContentPending: Bool { get }
  var receivedApplicationContext: [String: Any] { get }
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
  private var lastSentAt = Date.distantPast

  /// `onHolding` is called on the queue of the receiver.
  init(
    session: PhoneSession?, keeper: DocumentKeeper, steps: [StepLog] = [.app, .widget],
    onHolding: @escaping (DocumentKeeper.Holding) -> Void, redrawFace: @escaping () -> Void
  ) {
    self.session = session
    self.keeper = keeper
    self.steps = steps
    self.onHolding = onHolding
    self.redrawFace = redrawFace
  }

  /// At the start, and each time that the app opens.
  func refresh() {
    queue.async { [self] in
      finish(fileChanged: keeper.refresh())
      answer()
    }
  }

  /// The last context may not have been stored: it arrived before the first unlock, or the disk
  /// was full.
  func activated() {
    guard let context = session?.receivedApplicationContext else { return }
    queue.async { [self] in
      store(context)
      answer()
    }
  }

  /// By any of the three ways. The same document can come by each of them.
  func received(_ message: [String: Any]) {
    queue.async { [self] in
      record("document received")
      store(message)
      answer()
    }
  }

  /// The background task of WatchConnectivity ends when this returns: nothing is on its way any
  /// more, and what arrived is stored. The system cancels it when its time is over.
  func finishDeliveries() async {
    guard let session else { return }
    while !session.isActivated || session.hasContentPending {
      do { try await Task.sleep(for: .milliseconds(50)) } catch { return }
    }
    await withCheckedContinuation { done in queue.async { done.resume() } }
  }

  private func store(_ message: [String: Any]) {
    guard let document = PhoneMessage.document(in: message) else { return }
    finish(fileChanged: keeper.receive(document))
  }

  private func finish(fileChanged: Bool) {
    onHolding(keeper.holding)
    guard fileChanged else { return }
    record("document stored")
    redrawFace()
  }

  /// Also for a document that was refused: an iPhone that was installed again knows nothing of
  /// what the watch holds.
  private func answer() {
    guard let session, session.isActivated else { return }
    // Two equal contexts are sent once.
    let sentAt = max(Date(), lastSentAt + 0.001)
    guard
      let answer = PhoneMessage.answer(keeper.kept, steps: StepLog.text(steps), sentAt: sentAt)
    else { return }
    lastSentAt = sentAt
    // One that does not leave is replaced by the next one.
    try? session.updateApplicationContext(answer)
  }

  private func record(_ step: String) {
    var revision: Int64?
    if case .revision(let kept) = keeper.kept { revision = kept }
    steps.first?.record(step, revision: revision)
  }
}
