import ExpoModulesCore

public class LayoutMetricsModule: Module {
  public func definition() -> ModuleDefinition {
    Name("TimeCalendarLayoutMetrics")

    View(LayoutMetricsView.self) {
      ViewName("LayoutMetrics")
      Events("onMetricsChange")
    }

    View(KeyboardCommandsView.self) {
      ViewName("KeyboardCommands")
      Events("onCommand")
    }
  }
}
