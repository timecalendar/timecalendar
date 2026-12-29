import UIKit

/// The messages of the background and iOS. React Native Firebase keeps one completion
/// handler and one background task for all of them: a second message replaces those of the
/// first, and the end of one is then the end of both.
enum BackgroundMessages {
  /// iOS ends an app that takes 30 seconds. A busy simulator heard of an end 4 seconds late.
  private static let limit: TimeInterval = 23
  private static let messages = MessageEnds()

  static var startedApp: Bool { messages.startedApp }

  static func appBecameActive() { messages.appBecameActive() }

  /// The last delivery of this message, in milliseconds since 1970. Nil when it is over or
  /// unknown.
  static func delivery(of id: String) -> [String: Double]? {
    messages.delivery(of: id).map {
      ["number": Double($0.number), "receivedAt": ($0.receivedAt.timeIntervalSince1970 * 1000).rounded()]
    }
  }

  static func finish(_ number: Int, _ result: MessageResult) {
    messages.finish(number, result)
  }

  /// Call it on the main thread, after React Native Firebase got the same message. False
  /// when nothing can be done with it: it is over then.
  static func receive(
    _ id: String,
    at receivedAt: Date,
    hasWindow: Bool,
    in application: UIApplication,
    completionHandler: @escaping (UIBackgroundFetchResult) -> Void
  ) -> Bool {
    let number = messages.nextNumber()
    let task = application.beginBackgroundTask { finish(number, .failed) }
    messages.begin(number, of: id, at: receivedAt) { result in
      StepRecorder.record("message finished")
      StepRecorder.waitForFiles()
      completionHandler(result.fetchResult)
      application.endBackgroundTask(task)
    }
    StepRecorder.messageReceived(at: receivedAt, hasWindow: hasWindow)
    endFirebaseMessage(in: application)
    guard canReadData else {
      StepRecorder.record("database closed")
      finish(number, .failed)
      return false
    }
    let left = max(0, limit + receivedAt.timeIntervalSinceNow)
    DispatchQueue.main.asyncAfter(deadline: .now() + left) { finish(number, .failed) }
    return true
  }

  /// False from a restart of the iPhone until its first unlock: iOS encrypts the files.
  /// JavaScript that finds its database closed then would keep this error until the student
  /// opens the app. Also false before the first start of the app, which makes the file: there
  /// is no timetable to refresh yet.
  private static var canReadData: Bool {
    let database = URL.documentsDirectory.appending(path: "SQLite/student-data.db").path
    return FileHandle(forReadingAtPath: database) != nil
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

/// The Firebase libraries get the same message and always answer `noData`. Google's code, that
/// joins the answers for iOS, then gives it `noData` for our `failed`, and keeps our `newData`.
private extension MessageResult {
  var fetchResult: UIBackgroundFetchResult {
    switch self {
    case .newData: .newData
    case .noData: .noData
    case .failed: .failed
    }
  }
}
