import {
  createServer,
  IncomingMessage,
  Server,
  ServerResponse,
} from "node:http"
import { AddressInfo } from "node:net"
import { CalendarSyncService } from "modules/calendar-sync/services/calendar-sync.service"
import { IcalFetcher } from "modules/fetch/fetchers/ical-fetcher"
import { FetchService } from "modules/fetch/services/fetch.service"
import { SchoolStrategy } from "modules/fetch/strategies/school-strategy"

const makeIcs = (summary: string) =>
  [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Test//EN",
    "BEGIN:VEVENT",
    "UID:evt-1",
    "DTSTART:20260901T080000Z",
    "DTEND:20260901T100000Z",
    `SUMMARY:${summary}`,
    "LOCATION:Amphi 1",
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n")

describe("CalendarSyncService conditional 304 short-circuit", () => {
  let server: Server
  let port: number
  let handler: (req: IncomingMessage, res: ServerResponse) => void

  beforeAll(async () => {
    server = createServer((req, res) => handler(req, res))
    await new Promise<void>((resolve) =>
      server.listen(0, "127.0.0.1", () => resolve()),
    )
    port = (server.address() as AddressInfo).port
  })

  afterAll(async () => {
    server.closeAllConnections()
    await new Promise<void>((resolve) => server.close(() => resolve()))
  })

  it("skips calendar_content lock/diff and subject sync on 304 while preserving events and updating syncPlannedAt + recordSuccess", async () => {
    let etag = '"cal-v1"'
    let body = makeIcs("Algèbre v1")
    const statuses: number[] = []

    handler = (req, res) => {
      if (req.headers["if-none-match"] === etag) {
        statuses.push(304)
        res.writeHead(304, { ETag: etag }).end()
        return
      }
      statuses.push(200)
      res
        .writeHead(200, { "Content-Type": "text/calendar", ETag: etag })
        .end(body)
    }

    const fetchService = new FetchService([
      new SchoolStrategy({
        school: "cond-test",
        match: ["127.0.0.1"],
        fetcher: new IcalFetcher(),
      }),
    ])
    fetchService.configureCoalescing({ enabled: false })
    fetchService.configureConditionalRequests({ enabled: true })

    let storedEvents: unknown[] = []
    const calendarRepository = {
      claimSyncIfDue: jest.fn(async () => true),
      recordSyncAttempt: jest.fn(async () => undefined),
      restoreSyncPlan: jest.fn(async () => undefined),
      findOne: jest.fn(async (id: string) => ({ id })),
      save: jest.fn(async (c: Record<string, unknown>) => ({
        ...c,
        id: "new-cal",
      })),
    }
    const calendarContentRepository = {
      saveWithTransaction: jest.fn(
        async (_id: string, payload: { events: unknown[] }) => {
          storedEvents = payload.events
        },
      ),
      insertInitial: jest.fn(async (_id: string, events: unknown[]) => {
        storedEvents = events
      }),
    }
    const subjectService = {
      syncEventSubjects: jest.fn(async () => undefined),
    }
    const calendarRefreshService = {
      recordSuccess: jest.fn(async () => undefined),
      recordFailure: jest.fn(async () => undefined),
    }
    const metricsService = {
      recordAttempt: jest.fn(),
      upstreamStarted: jest.fn(),
      upstreamCompleted: jest.fn(),
      recordFetchOutcome: jest.fn(),
      add: jest.fn(),
      measurePhase: jest.fn((_name: string, fn: () => unknown) => fn()),
    }

    const syncService = new CalendarSyncService(
      fetchService,
      { findCodeById: jest.fn(async () => null) } as never,
      calendarRepository as never,
      calendarContentRepository as never,
      {} as never,
      subjectService as never,
      { create: jest.fn() } as never,
      metricsService as never,
      { detectAndLogChanges: jest.fn() } as never,
      calendarRefreshService as never,
    )

    const calendar = {
      id: "cal-123",
      url: `http://127.0.0.1:${port}/timetable.ics`,
      syncPlannedAt: new Date("2026-01-01T00:00:00.000Z"),
    }

    // 1. Initial sync (200 OK): persists content and commits ETag.
    await syncService.sync(calendar, { returnFullEntity: false })
    expect(statuses).toEqual([200])
    expect(calendarContentRepository.saveWithTransaction).toHaveBeenCalledTimes(
      1,
    )
    expect(subjectService.syncEventSubjects).toHaveBeenCalledTimes(1)
    expect(calendarRepository.recordSyncAttempt).toHaveBeenCalledTimes(1)
    expect(calendarRefreshService.recordSuccess).toHaveBeenCalledTimes(1)
    expect(storedEvents).toMatchObject([{ title: "Algèbre v1" }])

    // 2. Second sync (304 Not Modified): skips content write/diff and subject
    // sync, preserves existing events, and still updates syncPlannedAt + recordSuccess.
    await syncService.sync(calendar, { returnFullEntity: false })
    expect(statuses).toEqual([200, 304])
    expect(calendarContentRepository.saveWithTransaction).toHaveBeenCalledTimes(
      1,
    )
    expect(subjectService.syncEventSubjects).toHaveBeenCalledTimes(1)
    expect(calendarRepository.recordSyncAttempt).toHaveBeenCalledTimes(2)
    expect(calendarRefreshService.recordSuccess).toHaveBeenCalledTimes(2)
    expect(storedEvents).toMatchObject([{ title: "Algèbre v1" }])

    // 3. Third sync after upstream ICS changes (200 OK): writes new events.
    etag = '"cal-v2"'
    body = makeIcs("Algèbre v2")
    await syncService.sync(calendar, { returnFullEntity: false })
    expect(statuses).toEqual([200, 304, 200])
    expect(calendarContentRepository.saveWithTransaction).toHaveBeenCalledTimes(
      2,
    )
    expect(subjectService.syncEventSubjects).toHaveBeenCalledTimes(2)
    expect(calendarRepository.recordSyncAttempt).toHaveBeenCalledTimes(3)
    expect(calendarRefreshService.recordSuccess).toHaveBeenCalledTimes(3)
    expect(storedEvents).toMatchObject([{ title: "Algèbre v2" }])
  })
})
