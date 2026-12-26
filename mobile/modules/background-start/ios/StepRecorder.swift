import Foundation

/// The time of each step of the background work, in test builds only. It writes nothing
/// before a message arrives, so an ordinary start leaves no trace.
enum StepRecorder {
  static let isOn = Bundle.main.object(forInfoDictionaryKey: "RecordsBackgroundSteps") as? Bool ?? false

  private static let key = "background-steps"
  private static let limit = 500
  private static let lock = NSLock()
  private static var processStart: Date?
  private static var hasMessage = false

  static func processStarted() {
    processStart = Date()
  }

  /// iOS may connect a window even for a start in the background. Then the window
  /// starts JavaScript, and the trial must be able to tell.
  static func messageReceived(hasWindow: Bool) {
    lock.lock()
    defer { lock.unlock() }
    if !hasMessage, let processStart {
      append("process started", at: processStart)
    }
    hasMessage = true
    append(hasWindow ? "message received, window" : "message received, no window", at: Date())
  }

  static func record(_ name: String) {
    lock.lock()
    defer { lock.unlock() }
    if hasMessage {
      append(name, at: Date())
    }
  }

  static func steps() -> [[String: Any]] {
    UserDefaults.standard.array(forKey: key) as? [[String: Any]] ?? []
  }

  private static func append(_ name: String, at date: Date) {
    guard isOn else {
      return
    }
    let step: [String: Any] = ["name": name, "at": (date.timeIntervalSince1970 * 1000).rounded()]
    UserDefaults.standard.set(Array((steps() + [step]).suffix(limit)), forKey: key)
  }
}
