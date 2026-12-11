package expo.modules.schedulewidget

import android.content.Context
import android.content.Intent
import androidx.glance.appwidget.GlanceAppWidget
import androidx.glance.appwidget.GlanceAppWidgetReceiver

class ScheduleWidgetReceiver : GlanceAppWidgetReceiver() {
  override val glanceAppWidget: GlanceAppWidget = ScheduleGlanceWidget()

  override fun onReceive(context: Context, intent: Intent) {
    super.onReceive(context, intent)
    when (intent.action) {
      ScheduleRefreshScheduler.ACTION_REFRESH,
      Intent.ACTION_TIME_CHANGED,
      Intent.ACTION_TIMEZONE_CHANGED,
      Intent.ACTION_LOCALE_CHANGED -> {
        val pending = goAsync()
        ScheduleWidgetUpdater.update(context) { pending.finish() }
      }
    }
  }

  override fun onDisabled(context: Context) {
    super.onDisabled(context)
    ScheduleRefreshScheduler.cancel(context)
  }
}
