package expo.modules.schedulewidget

import android.content.Context
import android.text.format.DateFormat
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone

/**
 * French and English widget copy. The language follows the app's own setting
 * (the snapshot locale); before the first snapshot it follows the device.
 */
class ScheduleWidgetStrings(locale: String?) {
  val isFrench: Boolean = (locale ?: Locale.getDefault().language).startsWith("fr")

  val now get() = if (isFrench) "En cours" else "Now"
  val today get() = if (isFrench) "Aujourd’hui" else "Today"
  val tomorrow get() = if (isFrench) "Demain" else "Tomorrow"
  val noUpcoming get() = if (isFrench) "Aucun cours à venir" else "No upcoming classes"
  val openApp get() = if (isFrench) "Ouvrir TimeCalendar" else "Open TimeCalendar"
  val untitled get() = if (isFrench) "Sans titre" else "Untitled"
  val exam get() = if (isFrench) "Examen" else "Exam"
  val nextClass get() = if (isFrench) "Prochain cours" else "Next class"

  fun inMinutes(minutes: Long) = if (isFrench) "Dans $minutes min" else "In $minutes min"

  fun classes(count: Int) = when {
    isFrench -> "$count cours"
    count == 1 -> "1 class"
    else -> "$count classes"
  }

  fun moreEvents(count: Int) = when {
    isFrench -> if (count == 1) "+1 autre cours" else "+$count autres cours"
    count == 1 -> "+1 more class"
    else -> "+$count more classes"
  }

  fun tasks(count: Int) = when {
    isFrench -> if (count == 1) "1 tâche" else "$count tâches"
    count == 1 -> "1 task"
    else -> "$count tasks"
  }

  fun title(event: WidgetEvent) = event.title?.takeIf { it.isNotBlank() } ?: untitled
}

/** Dates in the snapshot's display zone and language, 12/24 h per the device. */
class ScheduleWidgetFormat(context: Context, snapshot: WidgetSnapshot?) {
  val locale: Locale = snapshot?.let { Locale.forLanguageTag(it.locale) } ?: Locale.getDefault()
  val zone: TimeZone = snapshot?.zone ?: TimeZone.getDefault()
  private val timePattern = DateFormat.getBestDateTimePattern(
    locale,
    if (DateFormat.is24HourFormat(context)) "Hm" else "hm",
  )

  private fun format(pattern: String, instant: Long): String =
    SimpleDateFormat(pattern, locale).apply { timeZone = zone }.format(Date(instant))

  fun time(instant: Long) = format(timePattern, instant)
  fun weekdayShort(instant: Long) = format("EEE", instant).trimEnd('.').uppercase(locale)
  fun weekdayLong(instant: Long) =
    format("EEEE", instant).replaceFirstChar { it.titlecase(locale) }
  fun dayNumber(instant: Long) = format("d", instant)
}
