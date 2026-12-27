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
@discardableResult
func begin(_ id: String, at receivedAt: Date = Date()) -> Int {
  let number = ends.nextNumber()
  ends.begin(number, of: id, at: receivedAt) {
    told.append("\(id) \($0.rawValue) \(Thread.isMainThread)")
  }
  return number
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
let a = begin("A", at: earlier)
check(ends.startedApp, "the first message marks the start")
check(ends.delivery(of: "A")?.receivedAt == earlier, "a message keeps the instant that iOS gave it")

let b = begin("B")
fromJavaScript { ends.finish(a, .newData) }
// The main thread has not run since: iOS could not have been told.
check(told.isEmpty && ends.delivery(of: "A") != nil, "a message is not over before iOS is told")
RunLoop.main.run(until: Date(timeIntervalSinceNow: 0.1))
check(told == ["A newData true"], "iOS learns the result, on the main thread")
check(ends.delivery(of: "A") == nil && ends.delivery(of: "B") != nil, "each message has its own end")

ends.finish(a, .failed)
ends.finish(99, .failed)
check(told.count == 1, "a message ends once")

ends.finish(b, .failed)
check(ends.delivery(of: "B") == nil && ends.startedApp, "a message that ended at once still marks the start")

let first = begin("C")
let second = begin("C")
check(told.suffix(2) == ["B failed true", "C noData true"], "a message given again ends its first delivery")
// The watchdog, iOS or JavaScript, late.
ends.finish(first, .failed)
check(ends.delivery(of: "C")?.number == second, "the end of a delivery does not end the next one of the same message")
ends.finish(second, .newData)
check(told.suffix(2) == ["C noData true", "C newData true"], "each delivery has its own result")

ends.appBecameActive()
begin("D")
check(!ends.startedApp, "a message after the student saw the app does not hold the screens")
