import ExpoModulesCore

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
  }
}
