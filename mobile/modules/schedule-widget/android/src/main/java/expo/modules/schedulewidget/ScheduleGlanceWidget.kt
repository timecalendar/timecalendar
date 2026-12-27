package expo.modules.schedulewidget

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.glance.GlanceId
import androidx.glance.GlanceModifier
import androidx.glance.GlanceTheme
import androidx.glance.LocalContext
import androidx.glance.LocalSize
import androidx.glance.currentState
import androidx.datastore.preferences.core.Preferences
import androidx.glance.action.Action
import androidx.glance.action.clickable
import androidx.glance.appwidget.GlanceAppWidget
import androidx.glance.appwidget.SizeMode
import androidx.glance.appwidget.action.actionStartActivity
import androidx.glance.appwidget.appWidgetBackground
import androidx.glance.appwidget.cornerRadius
import androidx.glance.appwidget.provideContent
import androidx.glance.background
import androidx.glance.color.ColorProvider
import androidx.glance.layout.Alignment
import androidx.glance.layout.Box
import androidx.glance.layout.Column
import androidx.glance.layout.Row
import androidx.glance.layout.Spacer
import androidx.glance.layout.fillMaxSize
import androidx.glance.layout.fillMaxWidth
import androidx.glance.layout.height
import androidx.glance.layout.padding
import androidx.glance.layout.width
import androidx.glance.material3.ColorProviders
import androidx.glance.semantics.contentDescription
import androidx.glance.semantics.semantics
import androidx.glance.text.FontWeight
import androidx.glance.text.Text
import androidx.glance.text.TextStyle

/**
 * TimeCalendar rose fallback for launchers without dynamic color (Android 11
 * and older), seeded from #E91E63. Android 12+ uses the wallpaper palette.
 */
private object RoseWidgetColors {
  val colors = ColorProviders(
    light = lightColorScheme(
      primary = Color(0xFFB8155A),
      onPrimary = Color(0xFFFFFFFF),
      primaryContainer = Color(0xFFFFD9E1),
      onPrimaryContainer = Color(0xFF3F0019),
      secondary = Color(0xFF74565E),
      onSecondary = Color(0xFFFFFFFF),
      secondaryContainer = Color(0xFFFFD9E1),
      onSecondaryContainer = Color(0xFF2B151B),
      tertiary = Color(0xFF7C5636),
      onTertiary = Color(0xFFFFFFFF),
      background = Color(0xFFFFF8F8),
      onBackground = Color(0xFF22191B),
      surface = Color(0xFFFFF8F8),
      onSurface = Color(0xFF22191B),
      surfaceVariant = Color(0xFFF3DDE1),
      onSurfaceVariant = Color(0xFF524346),
      outline = Color(0xFF847376),
    ),
    dark = darkColorScheme(
      primary = Color(0xFFFFB1C5),
      onPrimary = Color(0xFF65002E),
      primaryContainer = Color(0xFF8E0043),
      onPrimaryContainer = Color(0xFFFFD9E1),
      secondary = Color(0xFFE3BDC5),
      onSecondary = Color(0xFF422930),
      secondaryContainer = Color(0xFF5B3F46),
      onSecondaryContainer = Color(0xFFFFD9E1),
      tertiary = Color(0xFFEFBD94),
      onTertiary = Color(0xFF48290C),
      background = Color(0xFF191113),
      onBackground = Color(0xFFEFDFE1),
      surface = Color(0xFF191113),
      onSurface = Color(0xFFEFDFE1),
      surfaceVariant = Color(0xFF524346),
      onSurfaceVariant = Color(0xFFD6C2C5),
      outline = Color(0xFF9F8C8F),
    ),
  )
}

/** Compact strip ("next class") below this height, schedule list above. */
private val COMPACT_HEIGHT = 115.dp

class ScheduleGlanceWidget : GlanceAppWidget() {
  override val sizeMode: SizeMode = SizeMode.Exact

  override suspend fun provideGlance(context: Context, id: GlanceId) {
    ScheduleRefreshScheduler.scheduleNext(
      context,
      ScheduleSnapshotStore.read(context),
      System.currentTimeMillis(),
    )
    provideContent {
      // A Glance session outlives one update: read the snapshot and the clock
      // during composition, keyed on the revision every publish and boundary
      // refresh bumps, so a live session never redraws stale values.
      val revision = currentState<Preferences>()[ScheduleWidgetUpdater.REVISION] ?: 0L
      val appContext = LocalContext.current
      val snapshot = remember(revision) { ScheduleSnapshotStore.read(appContext) }
      val now = remember(revision) { System.currentTimeMillis() }
      val colors = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        GlanceTheme.colors
      } else {
        RoseWidgetColors.colors
      }
      GlanceTheme(colors = colors) {
        ScheduleWidgetContent(snapshot = snapshot, now = now)
      }
    }
  }
}

private class WidgetUi(
  context: Context,
  val snapshot: WidgetSnapshot?,
  val now: Long,
) {
  val strings = ScheduleWidgetStrings(snapshot?.locale)
  val format = ScheduleWidgetFormat(context, snapshot)
  val schedule: DaySchedule? = snapshot?.let { DaySchedule.at(now, it.events, it.zone) }
  private val packageName = context.packageName
  private val scheme = context.getString(R.string.schedule_widget_url_scheme)
  private val launchIntent: Intent? =
    context.packageManager.getLaunchIntentForPackage(packageName)

  val dayLabel: String
    get() = when (schedule?.relation) {
      DayRelation.TOMORROW -> strings.tomorrow
      DayRelation.LATER -> format.weekdayLong(schedule.dayStart)
      else -> strings.today
    }

  fun isLive(event: WidgetEvent) = event.startsAt <= now

  /**
   * "Now", the start time, "Tomorrow" or the weekday, for the featured event.
   * Never a minute countdown: Glance content only changes at class boundaries,
   * so "In 45 min" would stay on screen long after it stopped being true.
   */
  fun status(event: WidgetEvent): String {
    if (isLive(event)) return strings.now
    return when (schedule?.relation) {
      DayRelation.TOMORROW -> strings.tomorrow
      DayRelation.LATER -> format.weekdayLong(event.startsAt)
      else -> format.time(event.startsAt)
    }
  }

  /** The day of an event that is not today, for a view that shows only its time. */
  fun otherDay(event: WidgetEvent): String? =
    dayLabel.takeIf { !isLive(event) && schedule?.relation != DayRelation.TODAY }

  fun openApp(): Action? = launchIntent?.let { actionStartActivity(Intent(it)) }

  fun openEvent(event: WidgetEvent): Action? {
    if (event.path.isEmpty()) return openApp()
    val intent = Intent(Intent.ACTION_VIEW, Uri.parse("$scheme://${event.path}"))
      .setPackage(packageName)
      .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
    return actionStartActivity(intent)
  }
}

private fun eventColor(hex: String, fallback: Color): Color =
  try {
    Color(android.graphics.Color.parseColor(hex))
  } catch (_: IllegalArgumentException) {
    fallback
  }

private fun GlanceModifier.clickableOrSelf(action: Action?): GlanceModifier =
  if (action == null) this else clickable(action)

@Composable
private fun ScheduleWidgetContent(snapshot: WidgetSnapshot?, now: Long) {
  val ui = WidgetUi(LocalContext.current, snapshot, now)
  val size = LocalSize.current
  Box(
    modifier = GlanceModifier
      .fillMaxSize()
      .appWidgetBackground()
      .cornerRadius(26.dp)
      .background(GlanceTheme.colors.widgetBackground)
      .padding(horizontal = 14.dp, vertical = 12.dp)
      .clickableOrSelf(ui.openApp()),
  ) {
    val schedule = ui.schedule
    when {
      schedule == null -> EmptyState(ui)
      size.height < COMPACT_HEIGHT -> CompactNextClass(ui, schedule)
      else -> ScheduleList(ui, schedule, size.height.value)
    }
  }
}

@Composable
private fun EmptyState(ui: WidgetUi) {
  Column(
    modifier = GlanceModifier.fillMaxSize(),
    verticalAlignment = Alignment.CenterVertically,
    horizontalAlignment = Alignment.Start,
  ) {
    Text(
      text = ui.strings.noUpcoming,
      maxLines = 2,
      style = TextStyle(
        color = GlanceTheme.colors.onSurface,
        fontSize = 15.sp,
        fontWeight = FontWeight.Medium,
      ),
    )
    Text(
      text = ui.strings.openApp,
      maxLines = 1,
      style = TextStyle(
        color = GlanceTheme.colors.primary,
        fontSize = 13.sp,
        fontWeight = FontWeight.Medium,
      ),
    )
  }
}

/** One sleek row for a 1-row-high widget: time badge, title and room, count. */
@Composable
private fun CompactNextClass(ui: WidgetUi, schedule: DaySchedule) {
  val event = schedule.focus ?: return
  Row(
    modifier = GlanceModifier.fillMaxSize().clickableOrSelf(ui.openEvent(event)),
    verticalAlignment = Alignment.CenterVertically,
  ) {
    Box(
      modifier = GlanceModifier
        .cornerRadius(14.dp)
        .background(
          if (ui.isLive(event)) GlanceTheme.colors.primary else GlanceTheme.colors.primaryContainer,
        )
        .padding(horizontal = 10.dp, vertical = 6.dp),
      contentAlignment = Alignment.Center,
    ) {
      Text(
        text = if (ui.isLive(event)) ui.strings.now else ui.format.time(event.startsAt),
        maxLines = 1,
        style = TextStyle(
          color = if (ui.isLive(event)) {
            GlanceTheme.colors.onPrimary
          } else {
            GlanceTheme.colors.onPrimaryContainer
          },
          fontSize = 13.sp,
          fontWeight = FontWeight.Bold,
        ),
      )
    }
    Spacer(GlanceModifier.width(10.dp))
    Column(modifier = GlanceModifier.defaultWeight()) {
      Text(
        text = ui.strings.title(event),
        maxLines = 1,
        style = TextStyle(
          color = GlanceTheme.colors.onSurface,
          fontSize = 14.sp,
          fontWeight = FontWeight.Medium,
        ),
      )
      DetailLine(ui, event, day = ui.otherDay(event))
    }
    val others = schedule.events.size - 1
    if (others > 0) {
      Spacer(GlanceModifier.width(8.dp))
      Text(
        text = "+$others",
        maxLines = 1,
        style = TextStyle(
          color = GlanceTheme.colors.primary,
          fontSize = 13.sp,
          fontWeight = FontWeight.Bold,
        ),
      )
    }
  }
}

/**
 * The line under a title: the room at the start and the tasks at the end, so a
 * long room shortens and the tasks stay readable. Nothing when all are empty.
 */
@Composable
private fun DetailLine(ui: WidgetUi, event: WidgetEvent, day: String? = null) {
  val location = event.location?.takeIf { it.isNotBlank() }
  val tasks = event.pendingTasksCount.takeIf { it > 0 }?.let { ui.strings.tasks(it) }
  if (day == null && location == null && tasks == null) return
  val style = TextStyle(color = GlanceTheme.colors.onSurfaceVariant, fontSize = 12.sp)
  Row(modifier = GlanceModifier.fillMaxWidth()) {
    if (day != null) {
      Text(text = day, maxLines = 1, style = style)
      Spacer(GlanceModifier.width(8.dp))
    }
    if (location != null) {
      Text(
        text = location,
        maxLines = 1,
        modifier = GlanceModifier.defaultWeight(),
        style = style,
      )
    }
    if (tasks != null) {
      if (location != null) Spacer(GlanceModifier.width(8.dp))
      Text(text = tasks, maxLines = 1, style = style)
    }
  }
}

/** Google Calendar style: the date, "Today" and how many classes, then up to four rows. */
@Composable
private fun ScheduleList(ui: WidgetUi, schedule: DaySchedule, heightDp: Float) {
  val maxRows = ((heightDp - 24f - 30f) / 50f).toInt().coerceIn(1, 4)
  Column(modifier = GlanceModifier.fillMaxSize()) {
    Row(
      modifier = GlanceModifier.fillMaxWidth().padding(bottom = 6.dp),
      verticalAlignment = Alignment.CenterVertically,
    ) {
      Text(
        text = "${ui.format.weekdayShort(schedule.dayStart)} ${ui.format.dayNumber(schedule.dayStart)}",
        maxLines = 1,
        style = TextStyle(
          color = GlanceTheme.colors.primary,
          fontSize = 15.sp,
          fontWeight = FontWeight.Bold,
        ),
      )
      val style = TextStyle(
        color = GlanceTheme.colors.onSurfaceVariant,
        fontSize = 13.sp,
        fontWeight = FontWeight.Medium,
      )
      Spacer(GlanceModifier.width(8.dp))
      Text(
        // A later day is already named by its short weekday.
        text = if (schedule.relation == DayRelation.LATER) "" else ui.dayLabel,
        maxLines = 1,
        modifier = GlanceModifier.defaultWeight(),
        style = style,
      )
      Text(text = ui.strings.classes(schedule.events.size), maxLines = 1, style = style)
    }
    schedule.events.take(maxRows).forEach { event ->
      EventRow(ui, event, highlighted = event.uid == schedule.focus?.uid)
      Spacer(GlanceModifier.height(4.dp))
    }
    val hidden = schedule.events.size - maxRows
    if (hidden > 0) {
      Text(
        text = ui.strings.moreEvents(hidden),
        maxLines = 1,
        modifier = GlanceModifier.padding(start = 6.dp),
        style = TextStyle(color = GlanceTheme.colors.onSurfaceVariant, fontSize = 12.sp),
      )
    }
  }
}

@Composable
private fun EventRow(ui: WidgetUi, event: WidgetEvent, highlighted: Boolean) {
  val accent = eventColor(event.color, Color(0xFFE91E63))
  val title = ui.strings.title(event)
  Row(
    modifier = GlanceModifier
      .fillMaxWidth()
      .cornerRadius(14.dp)
      .background(
        if (highlighted) GlanceTheme.colors.secondaryContainer else GlanceTheme.colors.widgetBackground,
      )
      .padding(horizontal = 6.dp, vertical = 4.dp)
      .semantics { contentDescription = "$title, ${ui.format.time(event.startsAt)} – ${ui.format.time(event.endsAt)}" }
      .clickableOrSelf(ui.openEvent(event)),
    verticalAlignment = Alignment.CenterVertically,
  ) {
    Column(modifier = GlanceModifier.width(46.dp)) {
      Text(
        text = ui.format.time(event.startsAt),
        maxLines = 1,
        style = TextStyle(
          color = GlanceTheme.colors.onSurface,
          fontSize = 13.sp,
          fontWeight = FontWeight.Medium,
        ),
      )
      Text(
        text = ui.format.time(event.endsAt),
        maxLines = 1,
        style = TextStyle(color = GlanceTheme.colors.onSurfaceVariant, fontSize = 11.sp),
      )
    }
    Box(
      modifier = GlanceModifier
        .width(4.dp)
        .height(34.dp)
        .cornerRadius(2.dp)
        .background(ColorProvider(day = accent, night = accent)),
    ) {}
    Spacer(GlanceModifier.width(8.dp))
    Column(modifier = GlanceModifier.defaultWeight()) {
      Row(verticalAlignment = Alignment.CenterVertically) {
        if (event.isExam) {
          ExamBadge(ui)
          Spacer(GlanceModifier.width(4.dp))
        }
        Text(
          text = title,
          maxLines = 1,
          style = TextStyle(
            color = GlanceTheme.colors.onSurface,
            fontSize = 14.sp,
            fontWeight = FontWeight.Medium,
          ),
        )
      }
      DetailLine(ui, event)
    }
    if (highlighted) {
      Spacer(GlanceModifier.width(6.dp))
      Text(
        text = ui.status(event),
        maxLines = 1,
        style = TextStyle(
          color = GlanceTheme.colors.onSecondaryContainer,
          fontSize = 12.sp,
          fontWeight = FontWeight.Bold,
        ),
      )
    }
  }
}

@Composable
private fun ExamBadge(ui: WidgetUi) {
  Box(
    modifier = GlanceModifier
      .cornerRadius(6.dp)
      .background(GlanceTheme.colors.error)
      .padding(horizontal = 4.dp, vertical = 1.dp),
  ) {
    Text(
      text = ui.strings.exam.uppercase(ui.format.locale),
      maxLines = 1,
      style = TextStyle(
        color = GlanceTheme.colors.onError,
        fontSize = 10.sp,
        fontWeight = FontWeight.Bold,
      ),
    )
  }
}
