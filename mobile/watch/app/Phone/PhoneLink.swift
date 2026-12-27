import SwiftUI
import WatchConnectivity
import WatchCore
import WidgetKit

/// The link of the watch app with the iPhone, and what the screens show.
@MainActor
final class PhoneLink: NSObject, ObservableObject {
  static let shared = PhoneLink()

  /// Null for the short time before the stored file was read.
  @Published private(set) var holding: DocumentKeeper.Holding?

  private nonisolated let receiver: PhoneReceiver

  private override init() {
    let updates = AsyncStream.makeStream(of: DocumentKeeper.Holding.self)
    receiver = PhoneReceiver(
      session: WCSession.isSupported() ? WCSession.default : nil,
      keeper: DocumentKeeper(.shared),
      onHolding: { updates.continuation.yield($0) },
      redrawFace: { WidgetCenter.shared.reloadAllTimelines() })
    super.init()
    Task { [weak self] in
      for await holding in updates.stream { self?.holding = holding }
    }
  }

  /// At the launch, also of a start in the background: what waits comes only to an active session.
  func start() {
    receiver.refresh()
    guard WCSession.isSupported() else { return }
    WCSession.default.delegate = self
    WCSession.default.activate()
  }

  func refresh() { receiver.refresh() }

  nonisolated func finishDeliveries() async { await receiver.finishDeliveries() }
}

extension WCSession: PhoneSession {
  var isActivated: Bool { activationState == .activated }
}

extension PhoneLink: WCSessionDelegate {
  nonisolated func session(
    _ session: WCSession, activationDidCompleteWith activationState: WCSessionActivationState,
    error: Error?
  ) {
    if activationState == .activated { receiver.activated() }
  }

  nonisolated func session(
    _ session: WCSession, didReceiveApplicationContext applicationContext: [String: Any]
  ) {
    receiver.received(applicationContext)
  }

  nonisolated func session(_ session: WCSession, didReceiveMessage message: [String: Any]) {
    receiver.received(message)
  }

  nonisolated func session(_ session: WCSession, didReceiveUserInfo userInfo: [String: Any] = [:]) {
    receiver.received(userInfo)
  }
}
