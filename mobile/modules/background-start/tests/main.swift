import Foundation

// The rules of the ends of messages, without iOS. ci-background-start.yml runs it:
//   swiftc ios/MessageEnds.swift tests/main.swift -o /tmp/t && /tmp/t

func check(_ isRight: Bool, _ what: String) {
  guard isRight else {
    print("FAILED: \(what)")
    exit(1)
  }
  print("ok: \(what)")
}

let ends = MessageEnds()
var told: [String] = []
func begin(_ id: String, at receivedAt: Date = Date()) {
  ends.begin(id, at: receivedAt) { told.append("\(id) \($0.rawValue) \(Thread.isMainThread)") }
}
/// JavaScript calls from its own thread.
func fromJavaScript(_ work: @escaping () -> Void) {
  let isDone = DispatchSemaphore(value: 0)
  Thread.detachNewThread {
    work()
    isDone.signal()
  }
  isDone.wait()
}

check(!ends.startedApp, "an ordinary start is not a start by a message")

let earlier = Date(timeIntervalSinceNow: -3)
begin("A", at: earlier)
check(ends.startedApp, "the first message marks the start")
check(ends.receivedAt("A") == earlier, "a message keeps the instant that iOS gave it")

begin("B")
fromJavaScript { ends.finish("A", .newData) }
// The main thread has not run since: iOS could not have been told.
check(told.isEmpty && ends.receivedAt("A") != nil, "a message is not over before iOS is told")
RunLoop.main.run(until: Date(timeIntervalSinceNow: 0.1))
check(told == ["A newData true"], "iOS learns the result, on the main thread")
check(ends.receivedAt("A") == nil && ends.receivedAt("B") != nil, "each message has its own end")

ends.finish("A", .failed)
ends.finish("unknown", .failed)
check(told.count == 1, "a message ends once")

ends.finish("B", .failed)
check(ends.receivedAt("B") == nil && ends.startedApp, "a message that ended at once still marks the start")

begin("C")
begin("C")
ends.finish("C", .noData)
check(told.suffix(3) == ["B failed true", "C noData true", "C noData true"], "a message given twice ends twice")

ends.appBecameActive()
begin("D")
check(!ends.startedApp, "a message after the student saw the app does not hold the screens")
