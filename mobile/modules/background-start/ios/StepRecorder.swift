import Foundation

/// The time of each step of the background work, in test builds only. It writes nothing
/// before a message arrives, so an ordinary start leaves no trace.
enum StepRecorder {
  static let isOn = Bundle.main.object(forInfoDictionaryKey: "RecordsBackgroundSteps") as? Bool ?? false

  // Without file protection. A message can arrive after a restart, before the student
  // unlocks the phone: a protected file would then look empty, and lose its steps.
  private static let file = URL.applicationSupportDirectory.appending(path: "background-steps.json")
  private static let limit = 500
  /// In the background iOS can hold back the files of an app for seconds. The work that is
  /// measured must not wait for them.
  private static let files = DispatchQueue(label: "background-steps")
  private static let lock = NSLock()
  private static var processStart: Date?
  private static var hasMessage = false

  static func processStarted() {
    processStart = Date()
  }

  /// iOS may connect a window even for a start in the background. Then the window
  /// starts JavaScript, and the trial must be able to tell.
  static func messageReceived(at receivedAt: Date, hasWindow: Bool) {
    lock.lock()
    defer { lock.unlock() }
    if !hasMessage, let processStart {
      append("process started", at: processStart)
    }
    hasMessage = true
    append(hasWindow ? "message received, window" : "message received, no window", at: receivedAt)
  }

  static func record(_ name: String) {
    lock.lock()
    defer { lock.unlock() }
    if hasMessage {
      append(name, at: Date())
    }
  }

  /// Before iOS may stop the app.
  static func waitForFiles() {
    files.sync {}
  }

  static func steps() -> [[String: Any]] {
    files.sync(execute: read)
  }

  private static func read() -> [[String: Any]] {
    guard let data = try? Data(contentsOf: file) else {
      return []
    }
    let steps = (try? JSONSerialization.jsonObject(with: data)) as? [[String: Any]] ?? []
    return steps.filter { $0["name"] is String && $0["at"] is Double }
  }

  private static func append(_ name: String, at date: Date) {
    guard isOn else {
      return
    }
    let step: [String: Any] = ["name": name, "at": (date.timeIntervalSince1970 * 1000).rounded()]
    files.async {
      let kept = Array((read() + [step]).suffix(limit))
      try? FileManager.default.createDirectory(at: .applicationSupportDirectory, withIntermediateDirectories: true)
      try? JSONSerialization.data(withJSONObject: kept).write(to: file, options: [.atomic, .noFileProtection])
    }
  }
}
