package expo.modules.schedulewidget

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * The app side of the schedule widget: stores the snapshot JSON and redraws
 * every placed Glance widget. Writes that change nothing skip the redraw.
 */
class ScheduleWidgetModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("ScheduleWidget")

    AsyncFunction("setSnapshot") { json: String ->
      val context = appContext.reactContext
      if (context != null && ScheduleSnapshotStore.write(context, json)) {
        ScheduleWidgetUpdater.update(context)
      }
    }

    AsyncFunction("clearSnapshot") {
      val context = appContext.reactContext
      if (context != null) {
        ScheduleSnapshotStore.clear(context)
        ScheduleWidgetUpdater.update(context)
      }
    }

    AsyncFunction("reloadWidgets") {
      appContext.reactContext?.let { ScheduleWidgetUpdater.update(it) }
    }
  }
}
