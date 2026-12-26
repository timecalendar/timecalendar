import Foundation
import WatchConnectivity

/// The link of this app with its watch. Apple calls the delegate on a thread of its own
/// and JavaScript calls from another one, so everything goes through one queue.
enum PhoneWatchLink {
  static let queue = DispatchQueue(label: "timecalendar.watch-link", qos: .utility)
  static let link = WatchLinkCore(session: WCSession.isSupported() ? WCSession.default : nil)
  private static let delegate = PhoneSessionDelegate()

  /// Answers at once: the start of the app does not wait for the session.
  static func start() {
    queue.async {
      guard WCSession.isSupported() else { return }
      WCSession.default.delegate = delegate
      link.start()
    }
  }
}

extension WCSession: WatchSession {
  var isActivated: Bool { activationState == .activated }

  func sendMessage(_ message: [String: Any], onFailure: @escaping (Error) -> Void) {
    sendMessage(message, replyHandler: nil) { error in
      PhoneWatchLink.queue.async { onFailure(error) }
    }
  }

  func wakeFace(_ message: [String: Any]) {
    // Only the newest document matters to a watch that comes back.
    outstandingUserInfoTransfers.forEach { $0.cancel() }
    transferCurrentComplicationUserInfo(message)
  }
}

private final class PhoneSessionDelegate: NSObject, WCSessionDelegate {
  func session(
    _ session: WCSession,
    activationDidCompleteWith activationState: WCSessionActivationState,
    error: Error?
  ) {
    PhoneWatchLink.queue.async { PhoneWatchLink.link.activationEnded(error) }
  }

  func sessionDidBecomeInactive(_ session: WCSession) {
    PhoneWatchLink.queue.async { PhoneWatchLink.link.stateChanged() }
  }

  func sessionDidDeactivate(_ session: WCSession) {
    PhoneWatchLink.queue.async { PhoneWatchLink.link.deactivated() }
  }

  /// Paired, app installed or removed, widget put on the face or taken off.
  func sessionWatchStateDidChange(_ session: WCSession) {
    PhoneWatchLink.queue.async { PhoneWatchLink.link.stateChanged() }
  }

  func sessionReachabilityDidChange(_ session: WCSession) {
    PhoneWatchLink.queue.async { PhoneWatchLink.link.stateChanged() }
  }

  func session(_ session: WCSession, didReceiveApplicationContext applicationContext: [String: Any]) {
    PhoneWatchLink.queue.async { PhoneWatchLink.link.received(applicationContext) }
  }

  func session(
    _ session: WCSession,
    didFinish userInfoTransfer: WCSessionUserInfoTransfer,
    error: Error?
  ) {
    // One that a newer document replaced is not a failure.
    guard let error, userInfoTransfer.isCurrentComplicationInfo else { return }
    PhoneWatchLink.queue.async { PhoneWatchLink.link.sendFailed(.face, error) }
  }
}
