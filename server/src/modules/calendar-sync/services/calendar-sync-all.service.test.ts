// The real FetchService is used here — mocking at the fetcher boundary keeps
// strategy resolution (and therefore the resolved sync interval) real, which is
// what the Lyon 1 round-trip below actually exercises.
const icalFetcher: {
  fetch: jest.Mock<Promise<FetcherCalendarEvent[]>, []>
} = {
  fetch: jest.fn(() => Promise.resolve([])),
}

jest.mock("modules/fetch/fetchers/ical-fetcher", () => ({
  IcalFetcher: jest
    .fn()
    .mockImplementation(() => ({ fetch: icalFetcher.fetch })),
}))

import { QueueService } from "@lyrolab/nest-shared/queue"
import { NestExpressApplication } from "@nestjs/platform-express"
import { CalendarSyncModule } from "modules/calendar-sync/calendar-sync.module"
import {
  SYNC_CALENDAR_JOB,
  syncCalendarJobOptions,
} from "modules/calendar-sync/jobs/sync-calendar.job"
import { CalendarSyncAllService } from "modules/calendar-sync/services/calendar-sync-all.service"
import { CalendarSyncMetricsService } from "modules/calendar-sync/services/calendar-sync-metrics.service"
import { CalendarSyncService } from "modules/calendar-sync/services/calendar-sync.service"
import { calendarEventFactory } from "modules/calendar/factories/calendar-event.factory"
import { calendarFactory } from "modules/calendar/factories/calendar.factory"
import { CalendarContent } from "modules/calendar/models/calendar-content.entity"
import { Calendar } from "modules/calendar/models/calendar.entity"
import { CalendarRepository } from "modules/calendar/repositories/calendar.repository"
import { CalendarService } from "modules/calendar/services/calendar.service"
import { fetcherCalendarEventFactory } from "modules/fetch/factories/fetcher-calendar-event.factory"
import { FetcherCalendarEvent } from "modules/fetch/models/event.model"
import createTestApp from "test-utils/create-test-app"
import { DataSource } from "typeorm"

describe("CalendarSyncAllService", () => {
  let app: NestExpressApplication
  let service: CalendarSyncAllService
  let calendarSyncService: CalendarSyncService
  let dataSource: DataSource
  let events: FetcherCalendarEvent[]

  beforeAll(async () => {
    app = await createTestApp({ imports: [CalendarSyncModule] })
    service = app.get(CalendarSyncAllService)
    calendarSyncService = app.get(CalendarSyncService)
    dataSource = app.get(DataSource)
  })

  beforeEach(() => {
    events = [fetcherCalendarEventFactory.build()]
    icalFetcher.fetch.mockImplementation(async () => events)
  })

  const findCalendar = (calendarId: string) =>
    dataSource.getRepository(Calendar).findOneByOrFail({ id: calendarId })

  describe("syncAllForUser", () => {
    beforeEach(async () => {
      const mockDate = new Date("2022-01-05T12:00:00Z")
      jest.useFakeTimers({
        doNotFake: ["nextTick", "setImmediate"],
        now: mockDate,
      })
    })

    afterEach(() => {
      jest.useRealTimers()
    })

    it("fetches a calendar", async () => {
      const calendar = await calendarFactory()
        .school()
        .create({ syncPlannedAt: new Date("2022-01-05T11:00:00Z") })
      const data = await service.syncAllForUser({
        tokens: [calendar.token],
      })

      expect(data).toHaveLength(1)
      expect(data[0].calendar.id).toBe(calendar.id)
      expect(data[0].events).toHaveLength(1)
      expect(data[0].events[0].uid).toBe(events[0].uid)

      const updated = await findCalendar(calendar.id)
      expect(updated.lastAccessedAt).not.toBeNull()
    })

    it("fetches multiple calendars", async () => {
      const expected = [
        await calendarFactory()
          .school()
          .create({ syncPlannedAt: new Date("2022-01-05T11:00:00Z") }),
        await calendarFactory()
          .school()
          .create({ syncPlannedAt: new Date("2022-01-05T11:00:00Z") }),
      ]

      const data = await service.syncAllForUser({
        tokens: expected.map(({ token }) => token),
      })

      expect(data).toHaveLength(2)
      expect(data[0].calendar.id).toBe(expected[1].id)
      expect(data[1].calendar.id).toBe(expected[0].id)
    })

    it("returns the calendar even when the sync fails", async () => {
      const anotherEvent = calendarEventFactory.build()
      const calendar = await calendarFactory()
        .transient({ events: [anotherEvent] })
        .create({ syncPlannedAt: new Date("2022-01-05T11:00:00Z") })
      icalFetcher.fetch.mockRejectedValueOnce(new Error())

      const data = await service.syncAllForUser({
        tokens: [calendar.token],
      })

      expect(data).toHaveLength(1)
      expect(data[0].calendar.id).toBe(calendar.id)
      expect(data[0].events).toHaveLength(1)
      expect(data[0].events[0].uid).toBe(anotherEvent.uid)
    })

    it("syncs only user calendars", async () => {
      const [expected, untouched] = await calendarFactory().createList(2, {
        lastUpdatedAt: new Date("2022-01-05T11:00:00Z"),
        syncPlannedAt: new Date("2022-01-05T11:30:00Z"),
      })

      await service.syncAllForUser({ tokens: [expected.token] })

      const expectedUpdated = await findCalendar(expected.id)
      expect(expectedUpdated.lastUpdatedAt).toEqual(
        new Date("2022-01-05T12:00:00Z"),
      )
      const expectedUntouched = await findCalendar(untouched.id)
      expect(expectedUntouched.lastUpdatedAt).toEqual(
        new Date("2022-01-05T11:00:00Z"),
      )
      expect(icalFetcher.fetch).toHaveBeenCalledTimes(1)
    })

    it("sets last accessed at even for calendars that do not need a sync", async () => {
      const expected = await calendarFactory().create({
        lastUpdatedAt: new Date("2022-01-05T11:00:00Z"),
        syncPlannedAt: new Date("2022-01-05T11:30:00Z"),
      })
      const untouched = await calendarFactory().create({
        lastUpdatedAt: new Date("2022-01-05T11:00:00Z"),
        syncPlannedAt: new Date("2022-01-05T12:30:00Z"),
      })

      await service.syncAllForUser({
        tokens: [expected.token, untouched.token],
      })

      const expectedUpdated = await findCalendar(expected.id)
      expect(expectedUpdated.lastUpdatedAt).toEqual(
        new Date("2022-01-05T12:00:00Z"),
      )
      expect(expectedUpdated.lastAccessedAt).toEqual(
        new Date("2022-01-05T12:00:00Z"),
      )
      const expectedUntouched = await findCalendar(untouched.id)
      expect(expectedUntouched.lastUpdatedAt).toEqual(
        new Date("2022-01-05T11:00:00Z"),
      )
      expect(expectedUntouched.lastAccessedAt).toEqual(
        new Date("2022-01-05T12:00:00Z"),
      )

      expect(icalFetcher.fetch).toHaveBeenCalledTimes(1)
    })

    it("only reads what is saved in the background", async () => {
      const calendar = await calendarFactory().create({
        syncPlannedAt: new Date("2022-01-05T11:00:00Z"),
        lastAccessedAt: new Date("2022-01-01T12:00:00Z"),
      })

      const data = await service.syncAllForUser({
        tokens: [calendar.token],
        background: true,
      })

      expect(data.map((found) => found.calendar.id)).toEqual([calendar.id])
      expect(icalFetcher.fetch).not.toHaveBeenCalled()
      expect((await findCalendar(calendar.id)).lastAccessedAt).toEqual(
        new Date("2022-01-01T12:00:00Z"),
      )
    })

    it("fetches a Lyon 1 ADE calendar only once per hour with a fresh due window", async () => {
      const sourceUrl =
        "https://adelb.univ-lyon1.fr/jsp/custom/modules/plannings/anonymous_cal.jsp?resources=12345&projectId=6&calType=ical&firstDate=2020-01-01&lastDate=2020-01-02"
      const { token } = await calendarSyncService.createCalendar({
        url: sourceUrl,
        schoolName: "Lyon 1",
        name: "Lyon ADE",
        customData: null,
      })
      const calendar = await dataSource
        .getRepository(Calendar)
        .findOneByOrFail({ token })
      const fetchCalls = icalFetcher.fetch.mock.calls as unknown as [string][]

      expect(icalFetcher.fetch).toHaveBeenCalledTimes(1)
      expect(new URL(fetchCalls[0][0]).searchParams.get("firstDate")).toBe(
        "2021-01-05",
      )
      expect((await findCalendar(calendar.id)).syncPlannedAt).toEqual(
        new Date("2022-01-05T13:00:00Z"),
      )

      await service.syncAllForUser({ tokens: [calendar.token] })
      jest.setSystemTime(new Date("2022-01-05T12:45:00Z"))
      await service.syncAllForUser({ tokens: [calendar.token] })
      expect(icalFetcher.fetch).toHaveBeenCalledTimes(1)

      jest.setSystemTime(new Date("2022-01-06T13:05:00Z"))
      await service.syncAllForUser({ tokens: [calendar.token] })
      expect(icalFetcher.fetch).toHaveBeenCalledTimes(2)
      expect(new URL(fetchCalls[1][0]).searchParams.get("firstDate")).toBe(
        "2021-01-06",
      )
      expect((await findCalendar(calendar.id)).url).toBe(sourceUrl)
    })

    it("enqueues due calendars with saved content when staleWhileRevalidate is true", async () => {
      const savedEvent = calendarEventFactory.build()
      const calendar = await calendarFactory()
        .transient({ events: [savedEvent] })
        .create({ syncPlannedAt: new Date("2022-01-05T11:00:00Z") })
      const addBulk = jest
        .spyOn(app.get(QueueService), "addBulk")
        .mockResolvedValue([])

      const data = await service.syncAllForUser({
        tokens: [calendar.token],
        staleWhileRevalidate: true,
      })

      expect(data).toHaveLength(1)
      expect(data[0].events[0].uid).toBe(savedEvent.uid)
      expect(icalFetcher.fetch).not.toHaveBeenCalled()
      expect(addBulk).toHaveBeenCalledWith([
        {
          name: SYNC_CALENDAR_JOB,
          data: { calendarId: calendar.id },
          opts: { jobId: calendar.id, ...syncCalendarJobOptions },
        },
      ])
      addBulk.mockRestore()
    })

    it("syncs a brand-new calendar synchronously even with staleWhileRevalidate", async () => {
      const calendar = await calendarFactory().create({
        syncPlannedAt: new Date("2022-01-05T11:00:00Z"),
      })
      await dataSource
        .getRepository(CalendarContent)
        .delete({ calendar: { id: calendar.id } })
      const addBulk = jest
        .spyOn(app.get(QueueService), "addBulk")
        .mockResolvedValue([])

      const data = await service.syncAllForUser({
        tokens: [calendar.token],
        staleWhileRevalidate: true,
      })

      expect(icalFetcher.fetch).toHaveBeenCalledTimes(1)
      expect(addBulk).not.toHaveBeenCalled()
      expect(data[0].events[0].uid).toBe(events[0].uid)
      addBulk.mockRestore()
    })

    it("falls back to synchronous sync when QueueService is not provided", async () => {
      const savedEvent = calendarEventFactory.build()
      const calendar = await calendarFactory()
        .transient({ events: [savedEvent] })
        .create({ syncPlannedAt: new Date("2022-01-05T11:00:00Z") })
      const serviceWithoutQueue = new CalendarSyncAllService(
        calendarSyncService,
        app.get(CalendarRepository),
        app.get(CalendarService),
        app.get(CalendarSyncMetricsService),
      )

      const data = await serviceWithoutQueue.syncAllForUser({
        tokens: [calendar.token],
        staleWhileRevalidate: true,
      })

      expect(icalFetcher.fetch).toHaveBeenCalledTimes(1)
      expect(data[0].events[0].uid).toBe(events[0].uid)
    })
  })
})
