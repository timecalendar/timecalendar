package expo.modules.layoutmetrics

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class LayoutMetricsModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("TimeCalendarLayoutMetrics")

    View(FoldPostureView::class) {
      Name("FoldPosture")
      Events("onHingeChange")
    }
  }
}
