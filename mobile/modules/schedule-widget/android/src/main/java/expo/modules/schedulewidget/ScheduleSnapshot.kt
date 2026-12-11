package expo.modules.schedulewidget

import java.util.Calendar
import java.util.TimeZone
import org.json.JSONObject

/** One event of the snapshot the app publishes (src/features/widgets/data/snapshot.ts). */
data class WidgetEvent(
  val uid: String,
  val title: String?,
  val location: String?,
  /** Epoch milliseconds. */
  val startsAt: Long,
  val endsAt: Long,
  val color: String,
  val isExam: Boolean,
  val pendingTasksCount: Int,
  val kind: String,
  val path: String,
)

data class WidgetSnapshot(
  val version: Int,
  val generatedAt: Long,
  val locale: String,
  val timeZone: String,
  val events: List<WidgetEvent>,
) {
  val zone: TimeZone get() = TimeZone.getTimeZone(timeZone)

  companion object {
    const val SUPPORTED_VERSION = 1

    /** Null for anything this build cannot render (unknown version, corrupt JSON). */
    fun parse(json: String?): WidgetSnapshot? {
      if (json.isNullOrEmpty()) return null
      return try {
        val root = JSONObject(json)
        val version = root.getInt("version")
        if (version != SUPPORTED_VERSION) return null
        val rawEvents = root.getJSONArray("events")
        // One malformed event is skipped, not the whole snapshot.
        val events = (0 until rawEvents.length()).mapNotNull { index ->
          rawEvents.optJSONObject(index)?.let { parseEvent(it) }
        }
        WidgetSnapshot(
          version = version,
          generatedAt = root.optDouble("generatedAt", 0.0).toLong(),
          locale = root.optString("locale", "en"),
          timeZone = root.optString("timeZone", TimeZone.getDefault().id),
          events = events,
        )
      } catch (_: Exception) {
        null
      }
    }

    private fun parseEvent(event: JSONObject): WidgetEvent? =
      try {
        WidgetEvent(
          uid = event.getString("uid"),
          title = event.optionalString("title"),
          location = event.optionalString("location"),
          startsAt = event.getDouble("startsAt").toLong(),
          endsAt = event.getDouble("endsAt").toLong(),
          color = event.optString("color", ""),
          isExam = event.optBoolean("isExam", false),
          pendingTasksCount = event.optInt("pendingTasksCount", 0),
          kind = event.optString("kind", "synced"),
          path = event.optString("path", ""),
        )
      } catch (_: Exception) {
        null
      }

    private fun JSONObject.optionalString(key: String): String? =
      if (isNull(key)) null else optString(key).takeIf { it.isNotEmpty() }
  }
}

enum class DayRelation { TODAY, TOMORROW, LATER }

/**
 * What the widget shows at one instant: the day it is anchored on (today while
 * classes remain, else the next day with classes) and that day's remaining
 * events. Ended events disappear on their own, so the widget rolls from class to
 * class and from today to the next school day without the app running.
 */
data class DaySchedule(
  val dayStart: Long,
  val relation: DayRelation,
  val events: List<WidgetEvent>,
  val current: WidgetEvent?,
  val next: WidgetEvent?,
) {
  /** The ongoing event, else the next one. */
  val focus: WidgetEvent? get() = current ?: next ?: events.firstOrNull()

  companion object {
    fun at(now: Long, events: List<WidgetEvent>, zone: TimeZone): DaySchedule? {
      val remaining = events
        .filter { it.endsAt > now }
        .sortedWith(compareBy<WidgetEvent> { it.startsAt }.thenBy { it.uid })
      val first = remaining.firstOrNull() ?: return null
      val dayStart = startOfDay(maxOf(first.startsAt, now), zone)
      val dayEvents = remaining.filter { startOfDay(maxOf(it.startsAt, now), zone) == dayStart }
      val today = startOfDay(now, zone)
      val relation = when (dayStart) {
        today -> DayRelation.TODAY
        addDays(today, 1, zone) -> DayRelation.TOMORROW
        else -> DayRelation.LATER
      }
      return DaySchedule(
        dayStart = dayStart,
        relation = relation,
        events = dayEvents,
        current = dayEvents.firstOrNull { it.startsAt <= now },
        next = dayEvents.firstOrNull { it.startsAt > now },
      )
    }

    /**
     * The next instant the widget's content changes on its own: a class start or
     * end, or midnight (the day label). Null when nothing is ahead.
     */
    fun nextBoundary(now: Long, events: List<WidgetEvent>, zone: TimeZone): Long? {
      val instants = events
        .filter { it.endsAt > now }
        .flatMap { listOf(it.startsAt, it.endsAt) }
        .filter { it > now }
      if (instants.isEmpty()) return null
      return minOf(instants.min(), addDays(startOfDay(now, zone), 1, zone))
    }

    fun startOfDay(instant: Long, zone: TimeZone): Long {
      val calendar = Calendar.getInstance(zone)
      calendar.timeInMillis = instant
      calendar.set(Calendar.HOUR_OF_DAY, 0)
      calendar.set(Calendar.MINUTE, 0)
      calendar.set(Calendar.SECOND, 0)
      calendar.set(Calendar.MILLISECOND, 0)
      return calendar.timeInMillis
    }

    fun addDays(dayStart: Long, days: Int, zone: TimeZone): Long {
      val calendar = Calendar.getInstance(zone)
      calendar.timeInMillis = dayStart
      calendar.add(Calendar.DAY_OF_MONTH, days)
      return calendar.timeInMillis
    }
  }
}
