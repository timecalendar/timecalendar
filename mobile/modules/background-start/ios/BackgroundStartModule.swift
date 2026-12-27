import ExpoModulesCore
import UIKit

public class BackgroundStartModule: Module {
  public func definition() -> ModuleDefinition {
    Name("BackgroundStart")

    Constant("recordsSteps") {
      StepRecorder.isOn
    }

    Function("recordStep") { (name: String) in
      StepRecorder.record(name)
    }

    Function("getSteps") {
      StepRecorder.steps()
    }

    Function("startedByMessage") {
      BackgroundMessages.startedApp
    }

    Function("getDelivery") { (messageId: String) in
      BackgroundMessages.delivery(of: messageId)
    }

    Function("finishDelivery") { (number: Int, result: String) in
      BackgroundMessages.finish(number, MessageResult(rawValue: result) ?? .noData)
    }

    // React Native tells JavaScript nothing when the app goes from the background to the
    // moment before it is active.
    AsyncFunction("isInBackground") {
      UIApplication.shared.applicationState == .background
    }.runOnQueue(.main)
  }
}
