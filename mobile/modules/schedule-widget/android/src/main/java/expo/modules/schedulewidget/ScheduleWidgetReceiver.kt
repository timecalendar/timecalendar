package expo.modules.schedulewidget

import android.content.BroadcastReceiver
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
        // A broadcast has one pending result. On a language change Glance usually takes
        // it first and finishes it itself: then this returns null.
        val pending: BroadcastReceiver.PendingResult? = goAsync()
        ScheduleWidgetUpdater.update(context) { pending?.finish() }
      }
    }
  }

  override fun onDisabled(context: Context) {
    super.onDisabled(context)
    ScheduleRefreshScheduler.cancel(context)
  }
}
