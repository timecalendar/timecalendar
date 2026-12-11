package expo.modules.schedulewidget

import java.util.TimeZone
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class DayScheduleTest {
  private val zone = TimeZone.getTimeZone("Europe/Paris")
  private val hour = 3_600_000L
  // 2025-12-11T00:00:00+01:00
  private val midnight = 1_765_407_600_000L

  private fun event(uid: String, start: Long, end: Long) = WidgetEvent(
    uid = uid, title = uid, location = null, startsAt = start, endsAt = end,
    color = "#E91E63", isExam = false, pendingTasksCount = 0, kind = "synced",
    path = "event-details/$uid",
  )

  private val morning = event("morning", midnight + 8 * hour, midnight + 10 * hour)
  private val afternoon = event("afternoon", midnight + 14 * hour, midnight + 16 * hour)
  private val tomorrow = event("tomorrow", midnight + 32 * hour, midnight + 34 * hour)
  private val events = listOf(tomorrow, afternoon, morning)

  @Test
  fun featuresTheOngoingClass() {
    val schedule = DaySchedule.at(midnight + 9 * hour, events, zone)!!
    assertEquals(DayRelation.TODAY, schedule.relation)
    assertEquals("morning", schedule.current?.uid)
    assertEquals("afternoon", schedule.next?.uid)
    assertEquals(listOf("morning", "afternoon"), schedule.events.map { it.uid })
  }

  @Test
  fun rollsOverToTomorrowOnceTodayIsDone() {
    val schedule = DaySchedule.at(midnight + 17 * hour, events, zone)!!
    assertEquals(DayRelation.TOMORROW, schedule.relation)
    assertEquals(midnight + 24 * hour, schedule.dayStart)
    assertEquals("tomorrow", schedule.focus?.uid)
  }

  @Test
  fun isEmptyWhenEverythingEnded() {
    assertNull(DaySchedule.at(midnight + 40 * hour, events, zone))
  }

  @Test
  fun nextBoundaryIsTheNearestStartEndOrMidnight() {
    assertEquals(midnight + 10 * hour, DaySchedule.nextBoundary(midnight + 9 * hour, events, zone))
    assertEquals(midnight + 24 * hour, DaySchedule.nextBoundary(midnight + 17 * hour, events, zone))
    assertNull(DaySchedule.nextBoundary(midnight + 40 * hour, events, zone))
  }

  @Test
  fun parsesTheVersionOneSnapshotAndRejectsOthers() {
    val json = """{"version":1,"generatedAt":1,"locale":"fr","timeZone":"Europe/Paris","events":[
      {"uid":"a","title":null,"location":"B204","startsAt":10,"endsAt":20,"color":"#112233",
       "isExam":true,"pendingTasksCount":2,"kind":"synced","path":"event-details/a"}]}"""
    val snapshot = WidgetSnapshot.parse(json)!!
    assertEquals("fr", snapshot.locale)
    val parsed = snapshot.events.single()
    assertNull(parsed.title)
    assertEquals("B204", parsed.location)
    assertEquals(true, parsed.isExam)
    assertEquals(2, parsed.pendingTasksCount)
    assertNull(WidgetSnapshot.parse(json.replace("\"version\":1", "\"version\":2")))
    assertNull(WidgetSnapshot.parse("not json"))
  }
}

class DayScheduleEdgeTest {
  private val paris = TimeZone.getTimeZone("Europe/Paris")
  private val zone = java.time.ZoneId.of("Europe/Paris")

  private fun at(year: Int, month: Int, day: Int, hour: Int, minute: Int = 0): Long =
    java.time.ZonedDateTime.of(year, month, day, hour, minute, 0, 0, zone).toInstant().toEpochMilli()

  private fun event(uid: String, start: Long, end: Long) = WidgetEvent(
    uid = uid, title = uid, location = null, startsAt = start, endsAt = end,
    color = "#E91E63", isExam = false, pendingTasksCount = 0, kind = "synced",
    path = "event-details/$uid",
  )

  @Test
  fun rollsOverAcrossTheSpringForwardNight() {
    // 2026-03-29 has 23 hours in Paris.
    val monday = event("monday", at(2026, 3, 30, 8), at(2026, 3, 30, 10))
    val schedule = DaySchedule.at(at(2026, 3, 29, 20), listOf(monday), paris)!!
    assertEquals(DayRelation.TOMORROW, schedule.relation)
    assertEquals(at(2026, 3, 30, 0), schedule.dayStart)
    assertEquals(
      at(2026, 3, 30, 0),
      DaySchedule.nextBoundary(at(2026, 3, 29, 20), listOf(monday), paris),
    )
  }

  @Test
  fun keepsTheAutumnFallbackDayAt25Hours() {
    // 2026-10-25 has 25 hours in Paris.
    val start = DaySchedule.startOfDay(at(2026, 10, 25, 12), paris)
    assertEquals(at(2026, 10, 25, 0), start)
    assertEquals(at(2026, 10, 26, 0), DaySchedule.addDays(start, 1, paris))
    assertEquals(25L * 3_600_000, DaySchedule.addDays(start, 1, paris) - start)
  }

  @Test
  fun aClassSpanningMidnightIsOngoingOnTheNewDay() {
    val late = event("late", at(2026, 12, 11, 23), at(2026, 12, 12, 1))
    val before = DaySchedule.at(at(2026, 12, 11, 22), listOf(late), paris)!!
    assertEquals(DayRelation.TODAY, before.relation)
    assertEquals("late", before.next?.uid)

    val after = DaySchedule.at(at(2026, 12, 12, 0, 30), listOf(late), paris)!!
    assertEquals(DayRelation.TODAY, after.relation)
    assertEquals(at(2026, 12, 12, 0), after.dayStart)
    assertEquals("late", after.current?.uid)
  }

  @Test
  fun midnightIsTheBoundaryBeforeAClassEndingAfterIt() {
    val late = event("late", at(2026, 12, 11, 23), at(2026, 12, 12, 1))
    assertEquals(
      at(2026, 12, 12, 0),
      DaySchedule.nextBoundary(at(2026, 12, 11, 23, 30), listOf(late), paris),
    )
  }

  @Test
  fun skipsOneCorruptEventAndRejectsCorruptEnvelopes() {
    val snapshot = WidgetSnapshot.parse(
      """{"version":1,"locale":"en","timeZone":"Europe/Paris","events":[
        {"title":"no uid","startsAt":1,"endsAt":2},
        {"uid":"ok","startsAt":10,"endsAt":20},
        "not an object"]}""",
    )!!
    assertEquals(listOf("ok"), snapshot.events.map { it.uid })
    assertNull(WidgetSnapshot.parse("""{"version":1,"events":"nope"}"""))
    assertNull(WidgetSnapshot.parse("[]"))
    assertNull(WidgetSnapshot.parse(""))
    assertNull(WidgetSnapshot.parse(null))
  }
}
