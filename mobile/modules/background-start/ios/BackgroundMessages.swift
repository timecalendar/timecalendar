import UIKit

/// The messages that arrived in the background, each with its own end. React Native
/// Firebase keeps one completion handler and one background task for all of them: a second
/// message replaces those of the first, and the end of one is then the end of both.
enum BackgroundMessages {
  private struct Message {
    let receivedAt: Date
    let task: UIBackgroundTaskIdentifier
    let completionHandler: (UIBackgroundFetchResult) -> Void
  }

  /// iOS ends an app that takes 30 seconds.
  private static let limit: TimeInterval = 25
  private static let lock = NSLock()
  private static var messages: [String: Message] = [:]
  private static var hasMessage = false
  private static var wasActive = false

  /// A message came in the background, and the student has not seen the app since it started.
  static var startedApp: Bool {
    lock.withLock { hasMessage && !wasActive }
  }

  /// False from a restart of the iPhone until its first unlock: iOS encrypts the files.
  /// JavaScript that finds its database closed then would keep this error until the student
  /// opens the app.
  static var canReadData: Bool {
    let database = URL.documentsDirectory.appending(path: "SQLite/timecalendar.db").path
    return !FileManager.default.fileExists(atPath: database)
      || FileHandle(forReadingAtPath: database) != nil
  }

  static func appBecameActive() {
    lock.withLock { wasActive = true }
  }

  /// In milliseconds since 1970. Nil when the message is over or unknown.
  static func receivedAt(_ id: String) -> Double? {
    lock.withLock { messages[id]?.receivedAt }.map { ($0.timeIntervalSince1970 * 1000).rounded() }
  }

  /// Call it on the main thread, after React Native Firebase got the same message.
  static func receive(
    _ id: String,
    in application: UIApplication,
    completionHandler: @escaping (UIBackgroundFetchResult) -> Void
  ) {
    finish(id)
    let message = Message(
      receivedAt: Date(),
      task: application.beginBackgroundTask { finish(id) },
      completionHandler: completionHandler)
    lock.withLock {
      hasMessage = true
      messages[id] = message
    }
    endFirebaseMessage(in: application)
    DispatchQueue.main.asyncAfter(deadline: .now() + limit) { finish(id) }
  }

  static func finish(_ id: String) {
    guard let message = lock.withLock({ messages.removeValue(forKey: id) }) else {
      return
    }
    StepRecorder.record("message finished")
    let end = {
      message.completionHandler(.newData)
      UIApplication.shared.endBackgroundTask(message.task)
    }
    if Thread.isMainThread {
      end()
    } else {
      DispatchQueue.main.async(execute: end)
    }
  }

  /// Ours replace them. Its later calls, for this message or the next one, find nothing.
  private static func endFirebaseMessage(in application: UIApplication) {
    let type = NSClassFromString("RNFBMessagingAppDelegate") as? NSObject.Type
    let shared = NSSelectorFromString("sharedInstance")
    guard let type, type.responds(to: shared),
      let firebase = type.perform(shared)?.takeUnretainedValue() as? NSObject,
      ["completionHandler", "setCompletionHandler:", "backgroundTaskId", "setBackgroundTaskId:"]
        .allSatisfy({ firebase.responds(to: NSSelectorFromString($0)) }) else {
      StepRecorder.record("Firebase keeps its own end")
      return
    }
    let one = unsafeBitCast(firebase, to: FirebaseMessage.self)
    one.completionHandler?(.noData)
    one.completionHandler = nil
    if one.backgroundTaskId != .invalid {
      application.endBackgroundTask(one.backgroundTaskId)
      one.backgroundTaskId = .invalid
    }
  }
}

/// What `RNFBMessagingAppDelegate` declares in a private header.
@objc private protocol FirebaseMessage {
  var completionHandler: ((UIBackgroundFetchResult) -> Void)? { get set }
  var backgroundTaskId: UIBackgroundTaskIdentifier { get set }
}
