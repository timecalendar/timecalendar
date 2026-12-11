package expo.modules.schedulewidget

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import androidx.datastore.preferences.core.longPreferencesKey
import androidx.glance.appwidget.GlanceAppWidgetManager
import androidx.glance.appwidget.state.updateAppWidgetState
import androidx.glance.appwidget.updateAll
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch

/** The snapshot the app publishes, in app-private SharedPreferences. */
object ScheduleSnapshotStore {
  private const val PREFERENCES = "timecalendar_widget_snapshot"
  private const val KEY = "snapshot.v1"

  private fun preferences(context: Context) =
    context.applicationContext.getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE)

  fun readJson(context: Context): String? = preferences(context).getString(KEY, null)

  fun read(context: Context): WidgetSnapshot? = WidgetSnapshot.parse(readJson(context))

  /** Returns whether the stored snapshot changed. */
  fun write(context: Context, json: String): Boolean {
    if (readJson(context) == json) return false
    preferences(context).edit().putString(KEY, json).apply()
    return true
  }

  fun clear(context: Context) {
    preferences(context).edit().remove(KEY).apply()
  }
}

/**
 * Redraws every placed schedule widget off the main thread. Each redraw bumps a
 * revision in the widgets' Glance state: a running Glance session recomposes on
 * a state change and then re-reads the snapshot and the clock.
 */
object ScheduleWidgetUpdater {
  val REVISION = longPreferencesKey("schedule_snapshot_revision")
  private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)

  fun update(context: Context, onDone: () -> Unit = {}) {
    val appContext = context.applicationContext
    scope.launch {
      try {
        val now = System.currentTimeMillis()
        ScheduleRefreshScheduler.scheduleNext(appContext, ScheduleSnapshotStore.read(appContext), now)
        val ids = GlanceAppWidgetManager(appContext).getGlanceIds(ScheduleGlanceWidget::class.java)
        for (id in ids) {
          updateAppWidgetState(appContext, id) { state -> state[REVISION] = now }
        }
        ScheduleGlanceWidget().updateAll(appContext)
      } catch (_: Exception) {
        // A widget host failure must never surface in the app.
      } finally {
        onDone()
      }
    }
  }
}

/**
 * Wakes the widget at its next class boundary (start, end or midnight) so "Now"
 * and the day rollover appear on time. Inexact and non-waking: it fires when the
 * device is next awake, which is when a home screen can be seen anyway, and it
 * needs no exact-alarm permission (blocked in app.config.ts).
 */
object ScheduleRefreshScheduler {
  const val ACTION_REFRESH = "expo.modules.schedulewidget.action.REFRESH"

  private fun pendingIntent(context: Context): PendingIntent {
    val intent = Intent(context, ScheduleWidgetReceiver::class.java).setAction(ACTION_REFRESH)
    return PendingIntent.getBroadcast(
      context,
      0,
      intent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
  }

  fun scheduleNext(context: Context, snapshot: WidgetSnapshot?, now: Long) {
    val alarms = context.getSystemService(AlarmManager::class.java) ?: return
    val next = snapshot?.let { DaySchedule.nextBoundary(now, it.events, it.zone) }
    if (next == null) {
      alarms.cancel(pendingIntent(context))
      return
    }
    // A second late rather than early, so the redraw already sees the new state.
    alarms.set(AlarmManager.RTC, next + 1_000, pendingIntent(context))
  }

  fun cancel(context: Context) {
    context.getSystemService(AlarmManager::class.java)?.cancel(pendingIntent(context))
  }
}
