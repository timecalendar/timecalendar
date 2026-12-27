import Foundation

enum MessageResult: String {
  case newData, noData, failed
}

/// The messages that arrived in the background, each with its own end. No UIKit here:
/// tests/main.swift runs these rules on Linux.
final class MessageEnds {
  private struct Message {
    let receivedAt: Date
    let end: (MessageResult) -> Void
  }

  private let lock = NSLock()
  private var messages: [String: Message] = [:]
  private var hasMessage = false
  private var wasActive = false

  /// A message came in the background, and the student has not seen the app since it started.
  var startedApp: Bool {
    lock.withLock { hasMessage && !wasActive }
  }

  func appBecameActive() {
    lock.withLock { wasActive = true }
  }

  /// Nil when the message is over or unknown.
  func receivedAt(_ id: String) -> Date? {
    lock.withLock { messages[id]?.receivedAt }
  }

  /// Call it on the main thread.
  func begin(_ id: String, at receivedAt: Date, end: @escaping (MessageResult) -> Void) {
    finish(id, .noData)
    lock.withLock {
      hasMessage = true
      messages[id] = Message(receivedAt: receivedAt, end: end)
    }
  }

  /// Once for each message. The whole end is on the main thread, where iOS gives the
  /// messages and takes its time back: nothing comes between two parts of it.
  func finish(_ id: String, _ result: MessageResult) {
    guard Thread.isMainThread else {
      DispatchQueue.main.async { self.finish(id, result) }
      return
    }
    lock.withLock { messages.removeValue(forKey: id) }?.end(result)
  }
}
