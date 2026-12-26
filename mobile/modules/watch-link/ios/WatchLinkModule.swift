import ExpoModulesCore

public class WatchLinkModule: Module {
  public func definition() -> ModuleDefinition {
    Name("WatchLink")
    Events("onStateChange", "onSendFailure", "onSteps")

    OnCreate { [weak self] in
      PhoneWatchLink.queue.async { [weak self] in PhoneWatchLink.link.listener = self }
    }

    AsyncFunction("getState") { () -> [String: Any] in
      let link = PhoneWatchLink.link
      let state = link.currentState()
      return state.body.merging(["faceUpdatesLeft": link.faceUpdatesLeft()]) { $1 }
    }.runOnQueue(PhoneWatchLink.queue)

    AsyncFunction("send") { (document: String, wakesFace: Bool) -> [String: Any] in
      let result = PhoneWatchLink.link.send(document, wakesFace: wakesFace)
      return [
        "status": result.status.rawValue,
        "bytes": result.bytes,
        "sentBy": result.sentBy.map(\.rawValue),
        "failures": result.failures.map(\.body)
      ]
    }.runOnQueue(PhoneWatchLink.queue)

    AsyncFunction("getSteps") { () -> String? in
      PhoneWatchLink.link.receivedSteps()
    }.runOnQueue(PhoneWatchLink.queue)
  }
}

extension WatchLinkModule: WatchLinkListener {
  func watchStateChanged(_ state: WatchState) {
    sendEvent("onStateChange", state.body)
  }

  func watchSendFailed(_ failure: WatchSendFailure) {
    sendEvent("onSendFailure", failure.body)
  }

  func watchStepsArrived(_ steps: String) {
    sendEvent("onSteps", ["steps": steps])
  }
}

private extension WatchState {
  var body: [String: Any] {
    [
      "isSettled": isSettled,
      "isPaired": isPaired,
      "isAppInstalled": isAppInstalled,
      "isWidgetOnFace": isWidgetOnFace,
      "isReachable": isReachable
    ]
  }
}

private extension WatchSendFailure {
  var body: [String: Any] { ["step": step.rawValue, "code": code] }
}
