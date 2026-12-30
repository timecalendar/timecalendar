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

  const createHarness = () => {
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
    let contentSeq = 0
    let subjectSeq = 0
    const getVersion = () =>
      storedEvents.length > 0
        ? `content-${contentSeq}|subject-${subjectSeq}`
        : null

    const calendarRepository = {
      claimSyncIfDue: jest.fn(async () => true),
      recordSyncAttempt: jest.fn(async () => undefined),
      restoreSyncPlan: jest.fn(async () => undefined),
      findOne: jest.fn(async (id: string) => ({ id })),
      findPersistedContentVersion: jest.fn(async () => getVersion()),
      save: jest.fn(async (c: Record<string, unknown>) => ({
        ...c,
        id: "new-cal",
      })),
    }
    const calendarContentRepository = {
      saveWithTransaction: jest.fn(
        async (_id: string, payload: { events: unknown[] }) => {
          storedEvents = payload.events
          contentSeq++
        },
      ),
      insertInitial: jest.fn(async (_id: string, events: unknown[]) => {
        storedEvents = events
        contentSeq++
      }),
    }
    const subjectService = {
      syncEventSubjects: jest.fn(async () => {
        subjectSeq++
      }),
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

    return {
      syncService,
      calendarRepository,
      calendarContentRepository,
      subjectService,
      calendarRefreshService,
      getStoredEvents: () => storedEvents,
      setStoredEvents: (events: unknown[]) => {
        storedEvents = events
      },
      bumpExternalContentVersion: () => {
        contentSeq++
      },
    }
  }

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

    const {
      syncService,
      calendarRepository,
      calendarContentRepository,
      subjectService,
      calendarRefreshService,
      getStoredEvents,
    } = createHarness()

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
    expect(getStoredEvents()).toMatchObject([{ title: "Algèbre v1" }])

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
    expect(getStoredEvents()).toMatchObject([{ title: "Algèbre v1" }])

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
    expect(getStoredEvents()).toMatchObject([{ title: "Algèbre v2" }])
  })

  it("invalidates cached validator and fetches unconditionally when another worker changed the persisted version or content is missing", async () => {
    const etag = '"multi-worker-v1"'
    const seenIfNoneMatch: (string | undefined)[] = []

    handler = (req, res) => {
      const inm = req.headers["if-none-match"]
      seenIfNoneMatch.push(typeof inm === "string" ? inm : undefined)
      if (inm === etag) {
        res.writeHead(304, { ETag: etag }).end()
        return
      }
      res
        .writeHead(200, { "Content-Type": "text/calendar", ETag: etag })
        .end(makeIcs("Analyse"))
    }

    const {
      syncService,
      calendarContentRepository,
      subjectService,
      setStoredEvents,
      bumpExternalContentVersion,
    } = createHarness()

    const calendar = {
      id: "cal-multi",
      url: `http://127.0.0.1:${port}/multi-worker.ics`,
      syncPlannedAt: new Date("2026-01-01T00:00:00.000Z"),
    }

    // 1. Initial sync commits validator bound to version 1.
    await syncService.sync(calendar, { returnFullEntity: false })
    expect(calendarContentRepository.saveWithTransaction).toHaveBeenCalledTimes(
      1,
    )

    // 2. Another worker updates DB content -> version mismatch invalidates validator.
    bumpExternalContentVersion()
    await syncService.sync(calendar, { returnFullEntity: false })
    expect(calendarContentRepository.saveWithTransaction).toHaveBeenCalledTimes(
      2,
    )
    expect(subjectService.syncEventSubjects).toHaveBeenCalledTimes(2)

    // 3. Stored content disappears -> missing content invalidates validator.
    setStoredEvents([])
    await syncService.sync(calendar, { returnFullEntity: false })
    expect(calendarContentRepository.saveWithTransaction).toHaveBeenCalledTimes(
      3,
    )
    expect(subjectService.syncEventSubjects).toHaveBeenCalledTimes(3)

    // 4. Subsequent sync with matching persisted version gets 304 again.
    await syncService.sync(calendar, { returnFullEntity: false })
    expect(calendarContentRepository.saveWithTransaction).toHaveBeenCalledTimes(
      3,
    )

    expect(seenIfNoneMatch).toEqual([undefined, undefined, undefined, etag])
  })

  it("does not commit validator when subject sync fails after content commit and invalidates prior validator", async () => {
    let etag = '"partial-v1"'
    let body = makeIcs("Chimie v1")
    const seenIfNoneMatch: (string | undefined)[] = []

    handler = (req, res) => {
      const inm = req.headers["if-none-match"]
      seenIfNoneMatch.push(typeof inm === "string" ? inm : undefined)
      if (inm === etag) {
        res.writeHead(304, { ETag: etag }).end()
        return
      }
      res
        .writeHead(200, { "Content-Type": "text/calendar", ETag: etag })
        .end(body)
    }

    const { syncService, calendarContentRepository, subjectService } =
      createHarness()

    const calendar = {
      id: "cal-partial",
      url: `http://127.0.0.1:${port}/partial-fail.ics`,
      syncPlannedAt: new Date("2026-01-01T00:00:00.000Z"),
    }

    // 1. First sync succeeds and commits ETag v1.
    await syncService.sync(calendar, { returnFullEntity: false })

    // 2. Upstream updates to v2; content commits, then subject sync fails!
    etag = '"partial-v2"'
    body = makeIcs("Chimie v2")
    subjectService.syncEventSubjects.mockRejectedValueOnce(
      new Error("subject DB failure"),
    )
    await expect(
      syncService.sync(calendar, { returnFullEntity: false }),
    ).rejects.toThrow("subject DB failure")
    expect(calendarContentRepository.saveWithTransaction).toHaveBeenCalledTimes(
      2,
    )

    // 3. Next sync MUST NOT send any conditional header and must re-run subject sync.
    await syncService.sync(calendar, { returnFullEntity: false })
    expect(calendarContentRepository.saveWithTransaction).toHaveBeenCalledTimes(
      3,
    )
    expect(subjectService.syncEventSubjects).toHaveBeenCalledTimes(3)
    expect(seenIfNoneMatch).toEqual([undefined, '"partial-v1"', undefined])
  })

  it("invalidates and retries unconditionally if persisted version drifts while a 304 is in flight", async () => {
    const etag = '"drift-v1"'
    const seenIfNoneMatch: (string | undefined)[] = []

    const {
      syncService,
      calendarContentRepository,
      subjectService,
      bumpExternalContentVersion,
    } = createHarness()

    let bumpDuringNext304 = false
    handler = (req, res) => {
      const inm = req.headers["if-none-match"]
      seenIfNoneMatch.push(typeof inm === "string" ? inm : undefined)
      if (inm === etag) {
        if (bumpDuringNext304) {
          bumpDuringNext304 = false
          bumpExternalContentVersion()
        }
        res.writeHead(304, { ETag: etag }).end()
        return
      }
      res
        .writeHead(200, { "Content-Type": "text/calendar", ETag: etag })
        .end(makeIcs("Drift Course"))
    }

    const calendar = {
      id: "cal-drift",
      url: `http://127.0.0.1:${port}/drift.ics`,
      syncPlannedAt: new Date("2026-01-01T00:00:00.000Z"),
    }

    await syncService.sync(calendar, { returnFullEntity: false })
    expect(calendarContentRepository.saveWithTransaction).toHaveBeenCalledTimes(
      1,
    )

    // During sync 2's 304 response, another process updates the DB version.
    bumpDuringNext304 = true
    await syncService.sync(calendar, { returnFullEntity: false })
    expect(calendarContentRepository.saveWithTransaction).toHaveBeenCalledTimes(
      2,
    )
    expect(subjectService.syncEventSubjects).toHaveBeenCalledTimes(2)
    expect(seenIfNoneMatch).toEqual([undefined, etag, undefined])
  })
})
