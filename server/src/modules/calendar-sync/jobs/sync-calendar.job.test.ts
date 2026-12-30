const icalFetcher = {
  fetch: jest.fn(async () => {
    throw new Error("ADE unavailable")
  }),
}

jest.mock("modules/fetch/fetchers/ical-fetcher", () => ({
  IcalFetcher: jest
    .fn()
    .mockImplementation(() => ({ fetch: icalFetcher.fetch })),
}))

import { randomUUID } from "node:crypto"
import { NestExpressApplication } from "@nestjs/platform-express"
import { Job, Queue, QueueEvents, UnrecoverableError, Worker } from "bullmq"
import * as constants from "config/constants"
import { SYNC_QUEUE } from "config/queues"
import { CalendarSyncModule } from "modules/calendar-sync/calendar-sync.module"
import {
  SYNC_CALENDAR_JOB,
  SyncCalendarJob,
  SyncCalendarJobData,
  syncCalendarJobOptions,
} from "modules/calendar-sync/jobs/sync-calendar.job"
import { CalendarSyncService } from "modules/calendar-sync/services/calendar-sync.service"
import { calendarFactory } from "modules/calendar/factories/calendar.factory"
import createTestApp from "test-utils/create-test-app"
import { v4 } from "uuid"
import { CalendarSyncFailure } from "modules/calendar-sync/models/calendar-sync-failure"

const buildJob = (calendarId: string) =>
  ({ data: { calendarId } }) as Job<SyncCalendarJobData>

describe("SyncCalendarJob", () => {
  let app: NestExpressApplication
  let job: SyncCalendarJob
  let syncSpy: jest.SpyInstance

  beforeAll(async () => {
    app = await createTestApp({ imports: [CalendarSyncModule] })
    job = app.get(SyncCalendarJob)
  })

  beforeEach(() => {
    syncSpy = jest
      .spyOn(app.get(CalendarSyncService), "sync")
      .mockResolvedValue(undefined as never)
  })

  afterEach(() => {
    syncSpy.mockRestore()
  })

  afterAll(async () => {
    await app.close()
  })

  it("syncs the calendar it was enqueued for", async () => {
    const calendar = await calendarFactory().create()

    await job.process(buildJob(calendar.id))

    expect(syncSpy).toHaveBeenCalledTimes(1)
    expect(syncSpy).toHaveBeenCalledWith(
      expect.objectContaining({ id: calendar.id }),
      { returnFullEntity: false },
    )
  })

  it("completes silently when the calendar was deleted since fan-out", async () => {
    await expect(job.process(buildJob(v4()))).resolves.toBeUndefined()

    expect(syncSpy).not.toHaveBeenCalled()
  })

  it("propagates sync errors so BullMQ can retry", async () => {
    const calendar = await calendarFactory().create()
    syncSpy.mockRejectedValue(new Error("iCal source timed out"))

    await expect(job.process(buildJob(calendar.id))).rejects.toThrow(
      "iCal source timed out",
    )
  })

  it("stops terminal calendar failures after one execution", async () => {
    const calendar = await calendarFactory().create()
    syncSpy.mockRejectedValue(
      new CalendarSyncFailure("invalid_ical", new Error("bad feed")),
    )

    await expect(job.process(buildJob(calendar.id))).rejects.toBeInstanceOf(
      UnrecoverableError,
    )
    expect(syncSpy).toHaveBeenCalledTimes(1)
  })

  it("keeps transient classified failures retryable", async () => {
    const calendar = await calendarFactory().create()
    const failure = new CalendarSyncFailure(
      "service_unavailable",
      new Error("later"),
    )
    syncSpy.mockRejectedValue(failure)

    await expect(job.process(buildJob(calendar.id))).rejects.toBe(failure)
    expect(syncSpy).toHaveBeenCalledTimes(1)
  })

  it("does not bypass the persisted claim when BullMQ retries", async () => {
    syncSpy.mockRestore()
    const calendar = await calendarFactory().create({
      url: "https://adelb.univ-lyon1.fr/calendar.ics",
      syncPlannedAt: new Date("2000-01-01T00:00:00Z"),
    })

    await expect(job.process(buildJob(calendar.id))).rejects.toThrow(
      "ADE unavailable",
    )
    await expect(job.process(buildJob(calendar.id))).resolves.toBeUndefined()

    expect(icalFetcher.fetch).toHaveBeenCalledTimes(1)
  })

  it("removes failed deduplicated jobs immediately so re-enqueue succeeds after a terminal failure", async () => {
    expect(syncCalendarJobOptions.removeOnFail).toBe(true)
    const calendar = await calendarFactory().create()
    syncSpy
      .mockRejectedValueOnce(
        new CalendarSyncFailure("invalid_ical", new Error("bad feed")),
      )
      .mockResolvedValueOnce(undefined)

    const connection = { url: constants.REDIS_URL }
    const prefix = `test-swr-fail-${randomUUID()}`
    const queue = new Queue<SyncCalendarJobData>(SYNC_QUEUE, {
      connection,
      prefix,
    })
    const events = new QueueEvents(SYNC_QUEUE, { connection, prefix })
    const worker = new Worker<SyncCalendarJobData>(
      SYNC_QUEUE,
      (bullJob) => job.process(bullJob),
      { connection, prefix },
    )

    try {
      const first = await queue.add(
        SYNC_CALENDAR_JOB,
        { calendarId: calendar.id },
        { jobId: calendar.id, ...syncCalendarJobOptions },
      )
      await expect(first.waitUntilFinished(events, 9000)).rejects.toThrow(
        "bad feed",
      )

      // Failed job is removed immediately; re-enqueueing with the same jobId runs cleanly.
      const second = await queue.add(
        SYNC_CALENDAR_JOB,
        { calendarId: calendar.id },
        { jobId: calendar.id, ...syncCalendarJobOptions },
      )
      await second.waitUntilFinished(events, 9000)
      expect(syncSpy).toHaveBeenCalledTimes(2)
    } finally {
      await worker.close()
      await queue.obliterate({ force: true })
      await Promise.all([queue.close(), events.close()])
    }
  })
})
