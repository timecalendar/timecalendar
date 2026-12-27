import Foundation

enum MessageResult: String {
  case newData, noData, failed
}

/// The messages that arrived in the background. iOS can give the same one twice: each
/// delivery has its own number and its own end. No UIKit here: tests/main.swift runs these
/// rules on Linux.
final class MessageEnds {
  struct Delivery {
    let number: Int
    let receivedAt: Date
  }
  private struct Message {
    let delivery: Delivery
    let end: (MessageResult) -> Void
  }

  private let lock = NSLock()
  private var messages: [String: Message] = [:]
  private var lastNumber = 0
  private var hasMessage = false
  private var wasActive = false

  /// A message came in the background, and the student has not seen the app since it started.
  var startedApp: Bool {
    lock.withLock { hasMessage && !wasActive }
  }

  func appBecameActive() {
    lock.withLock { wasActive = true }
  }

  /// The last one of this message. Nil when it is over or unknown.
  func delivery(of id: String) -> Delivery? {
    lock.withLock { messages[id]?.delivery }
  }

  /// The number of the next delivery: iOS needs what ends it before `begin`.
  func nextNumber() -> Int {
    lock.withLock {
      lastNumber += 1
      return lastNumber
    }
  }

  /// Call it on the main thread. An earlier delivery of the same message is over then.
  func begin(
    _ number: Int, of id: String, at receivedAt: Date, end: @escaping (MessageResult) -> Void
  ) {
    if let earlier = delivery(of: id) {
      finish(earlier.number, .noData)
    }
    lock.withLock {
      hasMessage = true
      messages[id] = Message(delivery: Delivery(number: number, receivedAt: receivedAt), end: end)
    }
  }

  /// Once for each delivery. The whole end is on the main thread, where iOS gives the
  /// messages and takes its time back: nothing comes between two parts of it.
  func finish(_ number: Int, _ result: MessageResult) {
    guard Thread.isMainThread else {
      DispatchQueue.main.async { self.finish(number, result) }
      return
    }
    let message = lock.withLock {
      messages.first { $0.value.delivery.number == number }.flatMap { messages.removeValue(forKey: $0.key) }
    }
    message?.end(result)
  }
}
