import { NestExpressApplication } from "@nestjs/platform-express"
import { CalendarLogModule } from "modules/calendar-log/calendar-log.module"
import { CalendarLog } from "modules/calendar-log/models/calendar-log.entity"
import { CalendarLogRepository } from "modules/calendar-log/repositories/calendar-log.repository"
import { CalendarLogMetricsService } from "modules/calendar-log/services/calendar-log-metrics.service"
import { DetectCalendarChangeService } from "modules/calendar-log/services/detect-calendar-change.service"
import { calendarEventFactory } from "modules/calendar/factories/calendar-event.factory"
import { calendarFactory } from "modules/calendar/factories/calendar.factory"
import { CalendarEvent } from "modules/calendar/models/calendar-event.model"
import { EventType } from "modules/fetch/models/event.model"
import createTestApp from "test-utils/create-test-app"
import { assertChanges } from "test-utils/typeorm/assert-changes"
import { DataSource } from "typeorm"

describe("DetectCalendarChangeService", () => {
  let app: NestExpressApplication
  let service: DetectCalendarChangeService
  let repository: CalendarLogRepository
  let dataSource: DataSource

  beforeAll(async () => {
    app = await createTestApp({ imports: [CalendarLogModule] })
    service = app.get(DetectCalendarChangeService)
    repository = app.get(CalendarLogRepository)
    dataSource = app.get(DataSource)
  })

  beforeEach(async () => {
    const mockDate = new Date("2024-01-15T12:00:00Z")
    jest.useFakeTimers({
      doNotFake: ["nextTick", "setImmediate"],
      now: mockDate,
    })
    await dataSource.query("DELETE FROM calendar_log")
  })

  afterEach(() => {
    jest.useRealTimers()
  })

  afterAll(async () => {
    await app.close()
  })

  describe("detectAndLogChanges", () => {
    it("says in the title that a class is now cancelled", async () => {
      const calendar = await calendarFactory().create()
      const before = calendarEventFactory.build({
        title: "Algèbre",
        startsAt: new Date("2024-01-16T10:00:00Z"),
        endsAt: new Date("2024-01-16T11:00:00Z"),
      })

      await service.detectAndLogChanges(
        dataSource.manager,
        calendar.id,
        [before],
        [Object.assign({}, before, { fields: { canceled: true } })],
      )

      const [log] = await repository.findByCalendarId(calendar.id)
      expect(log.calendarChange.changedItems).toMatchObject([
        [{ title: "Algèbre" }, { title: "Annulé : Algèbre" }],
      ])
    })

    it("should create calendar log when events are added", async () => {
      const calendar = await calendarFactory().create()

      const oldEvents: CalendarEvent[] = []
      const newEvents: CalendarEvent[] = [
        {
          uid: "test-event-1",
          title: "New Event",
          startsAt: new Date("2024-01-16T10:00:00Z"), // tomorrow from mock date
          endsAt: new Date("2024-01-16T11:00:00Z"), // tomorrow + 1 hour
          location: "Test Location",
          allDay: false,
          description: null,
          teachers: [],
          tags: [],
          type: EventType.CM,
          fields: null,
          exportedAt: new Date("2024-01-15T12:00:00Z"),
        },
      ]

      await service.detectAndLogChanges(
        dataSource.manager,
        calendar.id,
        oldEvents,
        newEvents,
      )

      const logs = await repository.findByCalendarId(calendar.id)
      expect(logs).toHaveLength(1)

      const savedLog = logs[0]
      expect(savedLog.calendar.id).toBe(calendar.id)

      const changes = savedLog.calendarChange
      expect(changes.newItems).toHaveLength(1)
      expect(changes.oldItems).toHaveLength(0)
      expect(changes.changedItems).toHaveLength(0)
      expect(changes.newItems[0].title).toBe("New Event")
    })

    it("should not create calendar log when no changes detected", async () => {
      const calendar = await calendarFactory().create()

      const events: CalendarEvent[] = [
        {
          uid: "test-event-1",
          title: "Same Event",
          startsAt: new Date("2024-01-16T10:00:00Z"), // tomorrow from mock date
          endsAt: new Date("2024-01-16T11:00:00Z"), // tomorrow + 1 hour
          location: "Test Location",
          allDay: false,
          description: null,
          teachers: [],
          tags: [],
          type: EventType.TD,
          fields: null,
          exportedAt: new Date("2024-01-15T12:00:00Z"),
        },
      ]

      await service.detectAndLogChanges(
        dataSource.manager,
        calendar.id,
        events, // same events for old and new
        events,
      )

      const logs = await repository.findByCalendarId(calendar.id)
      expect(logs).toHaveLength(0)
    })

    it("should detect event changes", async () => {
      const calendar = await calendarFactory().create()

      const oldEvents: CalendarEvent[] = [
        {
          uid: "test-event-1",
          title: "Old Title",
          startsAt: new Date("2024-01-16T10:00:00Z"), // tomorrow from mock date
          endsAt: new Date("2024-01-16T11:00:00Z"), // tomorrow + 1 hour
          location: "Old Location",
          allDay: false,
          description: null,
          teachers: [],
          tags: [],
          type: EventType.TP,
          fields: null,
          exportedAt: new Date("2024-01-15T12:00:00Z"),
        },
      ]

      const newEvents: CalendarEvent[] = [
        {
          uid: "test-event-1",
          title: "New Title", // changed title
          startsAt: new Date("2024-01-16T10:00:00Z"), // tomorrow from mock date
          endsAt: new Date("2024-01-16T11:00:00Z"), // tomorrow + 1 hour
          location: "New Location", // changed location
          allDay: false,
          description: null,
          teachers: [],
          tags: [],
          type: EventType.TP,
          fields: null,
          exportedAt: new Date("2024-01-15T12:00:00Z"),
        },
      ]

      await assertChanges(dataSource, [[CalendarLog, 1]], () =>
        service.detectAndLogChanges(
          dataSource.manager,
          calendar.id,
          oldEvents,
          newEvents,
        ),
      )

      const logs = await repository.findByCalendarId(calendar.id)
      expect(logs).toHaveLength(1)

      const changes = logs[0].calendarChange
      expect(changes.changedItems).toHaveLength(1)
      expect(changes.newItems).toHaveLength(0)
      expect(changes.oldItems).toHaveLength(0)
    })

    it("rolls back the log when the surrounding transaction aborts", async () => {
      const calendar = await calendarFactory().create()

      const newEvents: CalendarEvent[] = [
        {
          uid: "test-event-1",
          title: "New Event",
          startsAt: new Date("2024-01-16T10:00:00Z"),
          endsAt: new Date("2024-01-16T11:00:00Z"),
          location: "Test Location",
          allDay: false,
          description: null,
          teachers: [],
          tags: [],
          type: EventType.CM,
          fields: null,
          exportedAt: new Date("2024-01-15T12:00:00Z"),
        },
      ]

      await expect(
        dataSource.transaction(async (manager) => {
          await service.detectAndLogChanges(manager, calendar.id, [], newEvents)
          throw new Error("abort")
        }),
      ).rejects.toThrow("abort")

      const logs = await repository.findByCalendarId(calendar.id)
      expect(logs).toHaveLength(0)
    })
  })

  describe("counters", () => {
    const future = new Date("2024-01-16T10:00:00Z")
    const past = new Date("2024-01-14T10:00:00Z")
    const event = (
      uid: string,
      title: string,
      startsAt = future,
    ): CalendarEvent => ({
      uid,
      title,
      startsAt,
      endsAt: startsAt,
      location: null,
      allDay: false,
      description: null,
      teachers: [],
      tags: [],
      type: EventType.CM,
      fields: null,
      exportedAt: past,
    })
    const abcd = ["a", "b", "c", "d"].map((uid) => event(uid, uid))

    const countsOf = async (old: CalendarEvent[], updated: CalendarEvent[]) => {
      const calendar = await calendarFactory().create()
      const record = jest.spyOn(
        app.get(CalendarLogMetricsService),
        "recordChangeRun",
      )
      await service.detectAndLogChanges(
        dataSource.manager,
        calendar.id,
        old,
        updated,
      )
      expect(record).toHaveBeenCalledTimes(1)
      return record.mock.calls[0]
    }

    it("counts a run without any change", async () => {
      expect(await countsOf(abcd, abcd)).toEqual([0, false])
    })

    it("does not flag a run where exactly half of the classes changed", async () => {
      const updated = [event("a", "x"), event("b", "y"), ...abcd.slice(2)]
      expect(await countsOf(abcd, updated)).toEqual([2, false])
    })

    it("flags a run where more than half of the classes changed", async () => {
      const updated = [event("a", "x"), event("b", "y"), abcd[3]]
      expect(await countsOf(abcd, updated)).toEqual([3, true])
    })

    it("does not count past classes, nor flag classes that are only added", async () => {
      const old = [event("p", "past", past), abcd[0]]
      expect(await countsOf(old, abcd)).toEqual([3, false])
    })
  })
})
