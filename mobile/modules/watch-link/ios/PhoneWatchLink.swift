import Foundation
import WatchConnectivity

/// The link of this app with its watch. Apple calls the delegate on a thread of its own
/// and JavaScript calls from another one, so everything goes through one queue.
enum PhoneWatchLink {
  static let queue = DispatchQueue(label: "timecalendar.watch-link", qos: .utility)
  /// Nil on an iPad, and in a build without the watch app, where it has no use. It can also
  /// crash there: on a simulator without the service `com.apple.wcd`, WatchConnectivity
  /// sometimes reads its connection while iOS closes it.
  private static let session: WCSession? =
    WatchBuild.hasWatchApp && WCSession.isSupported() ? .default : nil
  static let link = WatchLinkCore(
    session: session,
    isTestBuild: { isTestBuild }
  )
  private static let delegate = PhoneSessionDelegate()
  /// Read once, and only when the watch gives steps.
  private static let isTestBuild = WatchBuild.isForTests(config: embeddedConfig)

  /// The config of Expo that this build holds, where expo-constants puts it.
  private static var embeddedConfig: Data? {
    Bundle.main.url(forResource: "EXConstants", withExtension: "bundle")
      .flatMap { try? Data(contentsOf: $0.appendingPathComponent("app.config")) }
  }

  /// Answers at once: the start of the app does not wait for the session.
  static func start() {
    queue.async {
      guard let session else { return }
      session.delegate = delegate
      link.start()
    }
  }
}

extension WCSession: WatchSession {
  var isActivated: Bool { activationState == .activated }
  var waitingTransfers: [WatchTransfer] { outstandingUserInfoTransfers }

  /// Apple says to not use the folder of a session that is not activated.
  fileprivate var activeWatchFolder: URL? {
    activationState == .notActivated ? nil : watchDirectoryURL
  }

  func sendMessage(_ message: [String: Any], onFailure: @escaping (Error) -> Void) {
    sendMessage(message, replyHandler: nil) { error in
      PhoneWatchLink.queue.async { onFailure(error) }
    }
  }

  func wakeFace(_ message: [String: Any]) {
    transferCurrentComplicationUserInfo(message)
  }
}

extension WCSessionUserInfoTransfer: WatchTransfer {}

private final class PhoneSessionDelegate: NSObject, WCSessionDelegate {
  func session(
    _ session: WCSession,
    activationDidCompleteWith activationState: WCSessionActivationState,
    error: Error?
  ) {
    let folder = session.activeWatchFolder
    PhoneWatchLink.queue.async { PhoneWatchLink.link.activationEnded(error, folder: folder) }
  }

  func sessionDidBecomeInactive(_ session: WCSession) {
    stateChanged(session)
  }

  func sessionDidDeactivate(_ session: WCSession) {
    PhoneWatchLink.queue.async { PhoneWatchLink.link.deactivated() }
  }

  /// Paired, app installed or removed, widget put on the face or taken off.
  func sessionWatchStateDidChange(_ session: WCSession) {
    stateChanged(session)
  }

  func sessionReachabilityDidChange(_ session: WCSession) {
    stateChanged(session)
  }

  func session(_ session: WCSession, didReceiveApplicationContext applicationContext: [String: Any]) {
    let folder = session.activeWatchFolder
    PhoneWatchLink.queue.async { PhoneWatchLink.link.received(applicationContext, folder: folder) }
  }

  func session(
    _ session: WCSession,
    didFinish userInfoTransfer: WCSessionUserInfoTransfer,
    error: Error?
  ) {
    // One that a newer document replaced is not a failure.
    guard
      let error,
      userInfoTransfer.isCurrentComplicationInfo,
      WatchEnvelope.isOurs(userInfoTransfer.userInfo)
    else { return }
    PhoneWatchLink.queue.async { PhoneWatchLink.link.sendFailed(.face, error) }
  }

  private func stateChanged(_ session: WCSession) {
    let folder = session.activeWatchFolder
    PhoneWatchLink.queue.async { PhoneWatchLink.link.stateChanged(folder: folder) }
  }
}
