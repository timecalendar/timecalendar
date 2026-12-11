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
