import { randomUUID } from "node:crypto"
import { QueueBulkJob, QueueService } from "@lyrolab/nest-shared/queue"
import { NestExpressApplication } from "@nestjs/platform-express"
import { Queue, Worker } from "bullmq"
import * as constants from "config/constants"
import { NOTIFICATIONS_QUEUE } from "config/queues"
import { calendarLogFactory } from "modules/calendar-log/factories/calendar-log.factory"
import { CalendarChange } from "modules/calendar-log/models/calendar-change"
import { calendarFactory } from "modules/calendar/factories/calendar.factory"
import { Calendar } from "modules/calendar/models/calendar.entity"
import { SubscriberCalendarLog } from "modules/notification-pipeline/models/entities/subscriber-calendar-log.entity"
import * as mergeModule from "modules/notification-pipeline/models/merge-calendar-changes"
import { NotificationPipelineModule } from "modules/notification-pipeline/notification-pipeline.module"
import { NotificationDrainService } from "modules/notification-pipeline/services/notification-drain.service"
import { notificationSubscriptionFactory } from "modules/notification-subscription/factories/notification-subscription.factory"
import { NotificationSubscription } from "modules/notification-subscription/models/entities/notification-subscription.entity"
import { NotificationFrequency } from "modules/notification-subscription/models/notification-frequency.enum"
import {
  buildPushDeduplicationId,
  SEND_PUSH_DEDUPLICATION_TTL_MS,
  SEND_PUSH_JOB,
  SendPushJobData,
  sendPushJobOptions,
} from "modules/notifier/jobs/send-push.constants"
import * as pushBuilderModule from "modules/notifier/notifiers/fcm-push-builder"
import { PushDeliveryCoordinator } from "modules/notifier/services/push-delivery-coordinator"
import { addDays } from "date-fns"
import { nanoid } from "nanoid"
import createTestApp from "test-utils/create-test-app"
import { DataSource } from "typeorm"

describe("NotificationDrainService", () => {
  let app: NestExpressApplication
  let service: NotificationDrainService
  let dataSource: DataSource
  const add = jest.fn()
  const addBulk = jest.fn()

  beforeAll(async () => {
    app = await createTestApp(
      { imports: [NotificationPipelineModule] },
      {
        overrides: [
          {
            provide: QueueService,
            useValue: { add, addBulk },
          },
        ],
      },
    )
    service = app.get(NotificationDrainService)
    dataSource = app.get(DataSource)
  })

  beforeEach(() => {
    add.mockReset()
    add.mockResolvedValue(undefined)
    addBulk.mockReset()
    addBulk.mockResolvedValue([])
  })

  const soon = () => addDays(new Date(), 1)

  const changeWithNewEvent = (
    uid: string,
    startsAt: Date = soon(),
  ): CalendarChange => ({
    oldItems: [],
    newItems: [
      {
        uid,
        title: `Event ${uid}`,
        location: null,
        startsAt,
        endsAt: startsAt,
      },
    ],
    changedItems: [],
  })

  const createSubscription = (
    calendar: Calendar,
    overrides: Partial<NotificationSubscription> = {},
  ) =>
    notificationSubscriptionFactory()
      .withCalendars([calendar])
      .withFcmToken(`token_${nanoid()}`)
      .create(overrides)

  const createOutboxRow = async (
    subscriptionId: string,
    calendarId: string,
    calendarChange: CalendarChange,
    frequency = NotificationFrequency.IMMEDIATELY,
  ) => {
    const log = await calendarLogFactory()
      .calendar(calendarId)
      .transient({ calendarChange })
      .create()
    return dataSource
      .getRepository(SubscriberCalendarLog)
      .save({ subscriptionId, calendarLogId: log.id, frequency })
  }

  const outboxCount = () =>
    dataSource.getRepository(SubscriberCalendarLog).count()

  it("enqueues one detail push for a single change and deletes the rows", async () => {
    const calendar = await calendarFactory().create()
    const subscription = await createSubscription(calendar)
    const outboxRow = await createOutboxRow(
      subscription.id,
      calendar.id,
      changeWithNewEvent("a"),
    )

    await service.drain(NotificationFrequency.IMMEDIATELY)

    expect(add).not.toHaveBeenCalled()
    expect(addBulk).toHaveBeenCalledTimes(1)
    const [jobs] = addBulk.mock.calls[0]
    expect(jobs).toHaveLength(1)
    expect(jobs[0].name).toBe(SEND_PUSH_JOB)
    expect(jobs[0].opts).toEqual({
      ...sendPushJobOptions,
      deduplication: {
        id: buildPushDeduplicationId(subscription.id, [outboxRow.id]),
        ttl: SEND_PUSH_DEDUPLICATION_TTL_MS,
      },
    })
    expect(jobs[0].data.subscriptionId).toBe(subscription.id)
    expect(jobs[0].data.calendarIds).toEqual([calendar.id])
    expect(jobs[0].data.orderingKey).toMatch(/^\d{18}:\d{18}$/)
    expect(jobs[0].data.push.data.action).toBe("calendar_changed")
    expect(await outboxCount()).toBe(0)
  })

  it("batches multiple subscriptions into a single addBulk call", async () => {
    const calendar = await calendarFactory().create()
    const subscriptions = await Promise.all([
      createSubscription(calendar),
      createSubscription(calendar),
      createSubscription(calendar),
    ])
    for (const subscription of subscriptions) {
      await createOutboxRow(
        subscription.id,
        calendar.id,
        changeWithNewEvent("a"),
      )
    }

    await service.drain(NotificationFrequency.IMMEDIATELY)

    expect(add).not.toHaveBeenCalled()
    expect(addBulk).toHaveBeenCalledTimes(1)
    const [jobs] = addBulk.mock.calls[0]
    expect(jobs).toHaveLength(3)
    expect(
      jobs
        .map(
          (job: { data: { subscriptionId: string } }) =>
            job.data.subscriptionId,
        )
        .sort(),
    ).toEqual(subscriptions.map(({ id }) => id).sort())
    expect(await outboxCount()).toBe(0)
  })

  it("merges several logs into one digest push per subscription", async () => {
    const calendar = await calendarFactory().create()
    const subscription = await createSubscription(calendar)
    await createOutboxRow(subscription.id, calendar.id, changeWithNewEvent("a"))
    await createOutboxRow(subscription.id, calendar.id, changeWithNewEvent("b"))
    await createOutboxRow(subscription.id, calendar.id, changeWithNewEvent("c"))

    await service.drain(NotificationFrequency.IMMEDIATELY)

    expect(add).not.toHaveBeenCalled()
    expect(addBulk).toHaveBeenCalledTimes(1)
    const [[job]] = addBulk.mock.calls[0]
    expect(job.data.push.data.action).toBe("calendar_digest")
    expect(job.data.push.data.count).toBe("3")
    expect(await outboxCount()).toBe(0)
  })

  it("deletes rows without enqueuing when every change is filtered out", async () => {
    const calendar = await calendarFactory().create()
    const subscription = await createSubscription(calendar, { nbDaysAhead: 1 })
    await createOutboxRow(
      subscription.id,
      calendar.id,
      changeWithNewEvent("far", addDays(new Date(), 30)),
    )

    await service.drain(NotificationFrequency.IMMEDIATELY)

    expect(add).not.toHaveBeenCalled()
    expect(addBulk).not.toHaveBeenCalled()
    expect(await outboxCount()).toBe(0)
  })

  it("deletes rows of inactive subscriptions without enqueuing", async () => {
    const calendar = await calendarFactory().create()
    const subscription = await createSubscription(calendar, { isActive: false })
    await createOutboxRow(subscription.id, calendar.id, changeWithNewEvent("a"))

    await service.drain(NotificationFrequency.IMMEDIATELY)

    expect(add).not.toHaveBeenCalled()
    expect(addBulk).not.toHaveBeenCalled()
    expect(await outboxCount()).toBe(0)
  })

  it("drains only the requested frequency tier", async () => {
    const calendar = await calendarFactory().create()
    const subscription = await createSubscription(calendar)
    await createOutboxRow(
      subscription.id,
      calendar.id,
      changeWithNewEvent("a"),
      NotificationFrequency.DAILY,
    )

    await service.drain(NotificationFrequency.IMMEDIATELY)

    expect(add).not.toHaveBeenCalled()
    expect(addBulk).not.toHaveBeenCalled()
    expect(await outboxCount()).toBe(1)
  })

  it("memoizes push computation across homogeneous subscribers with byte-identical payloads", async () => {
    const calendar = await calendarFactory().create()
    const subs = await Promise.all(
      Array.from({ length: 8 }, () =>
        createSubscription(calendar, {
          locale: "fr",
          timezone: "Europe/Paris",
          nbDaysAhead: 7,
        }),
      ),
    )
    const change = changeWithNewEvent("shared-1")
    const log = await calendarLogFactory()
      .calendar(calendar.id)
      .transient({ calendarChange: change })
      .create()
    await dataSource.getRepository(SubscriberCalendarLog).save(
      subs.map((sub) => ({
        subscriptionId: sub.id,
        calendarLogId: log.id,
        frequency: NotificationFrequency.IMMEDIATELY,
      })),
    )

    const mergeSpy = jest.spyOn(mergeModule, "mergeCalendarChanges")
    const filterSpy = jest.spyOn(mergeModule, "filterByDaysAhead")
    const buildSpy = jest.spyOn(pushBuilderModule, "buildCalendarChangedPush")

    try {
      await service.drain(NotificationFrequency.IMMEDIATELY)

      expect(add).not.toHaveBeenCalled()
      expect(addBulk).toHaveBeenCalledTimes(1)
      const [jobs] = addBulk.mock.calls[0]
      expect(jobs).toHaveLength(8)
      expect(mergeSpy).toHaveBeenCalledTimes(1)
      expect(filterSpy).toHaveBeenCalledTimes(1)
      expect(buildSpy).toHaveBeenCalledTimes(1)

      const referencePush = pushBuilderModule.buildCalendarChangedPush({
        changes: mergeModule.filterByDaysAhead(
          mergeModule.mergeCalendarChanges([log.calendarChange]),
          7,
          new Date(),
        ),
        locale: "fr",
        timezone: "Europe/Paris",
      })
      const expectedPushJson = JSON.stringify(referencePush)
      const seenSubIds = new Set<string>()
      for (const { data: jobData } of jobs) {
        seenSubIds.add(jobData.subscriptionId)
        expect(jobData.calendarIds).toEqual([calendar.id])
        expect(JSON.stringify(jobData.push)).toBe(expectedPushJson)
      }
      expect(seenSubIds).toEqual(new Set(subs.map((s) => s.id)))
      expect(await outboxCount()).toBe(0)
    } finally {
      jest.restoreAllMocks()
    }
  })

  it("produces byte-identical payloads across heterogeneous locales, timezones, nbDaysAhead, and calendar sets", async () => {
    const calA = await calendarFactory().create()
    const calB = await calendarFactory().create()

    const nowDate = new Date()
    const in12Hours = new Date(nowDate.getTime() + 12 * 60 * 60 * 1000)
    const in3Days = addDays(nowDate, 3)
    const in10Days = addDays(nowDate, 10)

    // Cal A has 1 event in 3 days and 1 event in 10 days.
    // nbDaysAhead=1 -> 0 changes (no push); nbDaysAhead=7 -> 1 change (detail);
    // nbDaysAhead=14 -> 2 changes (digest).
    const logA = await calendarLogFactory()
      .calendar(calA.id)
      .transient({
        calendarChange: {
          oldItems: [],
          newItems: [
            {
              uid: "a-3d",
              title: "Algebre",
              location: "B203",
              startsAt: in3Days,
              endsAt: new Date(in3Days.getTime() + 60 * 60 * 1000),
            },
            {
              uid: "a-10d",
              title: "Physique",
              location: null,
              startsAt: in10Days,
              endsAt: new Date(in10Days.getTime() + 60 * 60 * 1000),
            },
          ],
          changedItems: [],
        },
      })
      .create()

    // Cal B has 1 event in 12 hours (inside every horizon).
    const logB = await calendarLogFactory()
      .calendar(calB.id)
      .transient({
        calendarChange: {
          oldItems: [],
          newItems: [
            {
              uid: "b-12h",
              title: "Chimie",
              location: "Amphi A",
              startsAt: in12Hours,
              endsAt: new Date(in12Hours.getTime() + 60 * 60 * 1000),
            },
          ],
          changedItems: [],
        },
      })
      .create()

    const configs = [
      {
        locale: "fr" as const,
        timezone: "Europe/Paris",
        nbDaysAhead: 1,
        logs: [logA],
      },
      {
        locale: "fr" as const,
        timezone: "Europe/Paris",
        nbDaysAhead: 7,
        logs: [logA],
      },
      {
        locale: "en" as const,
        timezone: "America/Martinique",
        nbDaysAhead: 7,
        logs: [logA],
      },
      {
        locale: "fr" as const,
        timezone: "Asia/Tokyo",
        nbDaysAhead: 7,
        logs: [logA],
      },
      {
        locale: "fr" as const,
        timezone: "Europe/Paris",
        nbDaysAhead: 14,
        logs: [logA],
      },
      {
        locale: "en" as const,
        timezone: "Europe/Paris",
        nbDaysAhead: 14,
        logs: [logA],
      },
      {
        locale: "en" as const,
        timezone: "America/Martinique",
        nbDaysAhead: 7,
        logs: [logA, logB],
      },
      {
        locale: "fr" as const,
        timezone: "Europe/Paris",
        nbDaysAhead: 1,
        logs: [logB],
      },
    ]

    const subs = await Promise.all(
      configs.map((cfg) =>
        createSubscription(calA, {
          locale: cfg.locale,
          timezone: cfg.timezone,
          nbDaysAhead: cfg.nbDaysAhead,
        }),
      ),
    )

    const outboxToSave: {
      subscriptionId: string
      calendarLogId: string
      frequency: NotificationFrequency
      createdAt: Date
    }[] = []
    configs.forEach((cfg, idx) => {
      cfg.logs.forEach((log, logIdx) => {
        outboxToSave.push({
          subscriptionId: subs[idx].id,
          calendarLogId: log.id,
          frequency: NotificationFrequency.IMMEDIATELY,
          createdAt: new Date(nowDate.getTime() + logIdx * 1000),
        })
      })
    })
    await dataSource.getRepository(SubscriberCalendarLog).save(outboxToSave)

    await service.drain(NotificationFrequency.IMMEDIATELY)

    const [bulkJobs] = addBulk.mock.calls[0]
    const jobsBySub = new Map<string, any>(
      bulkJobs.map((j: { data: any }) => [j.data.subscriptionId, j.data]),
    )

    configs.forEach((cfg, idx) => {
      const sub = subs[idx]
      const expectedMerged = mergeModule.mergeCalendarChanges(
        cfg.logs.map((l) => l.calendarChange),
      )
      const expectedFiltered = mergeModule.filterByDaysAhead(
        expectedMerged,
        cfg.nbDaysAhead,
        nowDate,
      )
      const expectedPush = pushBuilderModule.buildCalendarChangedPush({
        changes: expectedFiltered,
        locale: cfg.locale,
        timezone: cfg.timezone,
      })

      const job = jobsBySub.get(sub.id)
      if (!expectedPush) {
        expect(job).toBeUndefined()
      } else {
        expect(job).toBeDefined()
        expect(JSON.stringify(job.push)).toBe(JSON.stringify(expectedPush))
        const expectedCalendarIds = Array.from(
          new Set(cfg.logs.map((l) => (l.id === logA.id ? calA.id : calB.id))),
        )
        expect(job.calendarIds).toEqual(expectedCalendarIds)
      }
    })
    expect(await outboxCount()).toBe(0)
  })

  it("preserves last-write-wins log order when multiple logs modify the same event uid", async () => {
    const calendar = await calendarFactory().create()
    const [subNewThenCancel, subCancelThenNew] = await Promise.all([
      createSubscription(calendar),
      createSubscription(calendar),
    ])
    const start = soon()
    const event = {
      uid: "same-uid",
      title: "TD Info",
      location: "Salle 12",
      startsAt: start,
      endsAt: start,
    }
    const newLog = await calendarLogFactory()
      .calendar(calendar.id)
      .transient({
        calendarChange: { oldItems: [], newItems: [event], changedItems: [] },
      })
      .create()
    const cancelLog = await calendarLogFactory()
      .calendar(calendar.id)
      .transient({
        calendarChange: { oldItems: [event], newItems: [], changedItems: [] },
      })
      .create()

    const t1 = new Date("2026-10-01T10:00:00.000Z")
    const t2 = new Date("2026-10-01T10:05:00.000Z")
    await dataSource.getRepository(SubscriberCalendarLog).save([
      {
        subscriptionId: subNewThenCancel.id,
        calendarLogId: newLog.id,
        frequency: NotificationFrequency.IMMEDIATELY,
        createdAt: t1,
      },
      {
        subscriptionId: subNewThenCancel.id,
        calendarLogId: cancelLog.id,
        frequency: NotificationFrequency.IMMEDIATELY,
        createdAt: t2,
      },
      {
        subscriptionId: subCancelThenNew.id,
        calendarLogId: cancelLog.id,
        frequency: NotificationFrequency.IMMEDIATELY,
        createdAt: t1,
      },
      {
        subscriptionId: subCancelThenNew.id,
        calendarLogId: newLog.id,
        frequency: NotificationFrequency.IMMEDIATELY,
        createdAt: t2,
      },
    ])

    await service.drain(NotificationFrequency.IMMEDIATELY)

    const [bulkJobs] = addBulk.mock.calls[0]
    const jobsBySub = new Map<string, any>(
      bulkJobs.map((j: { data: any }) => [j.data.subscriptionId, j.data]),
    )
    expect(
      JSON.parse(jobsBySub.get(subNewThenCancel.id).push.data.payload).type,
    ).toBe("cancel")
    expect(
      JSON.parse(jobsBySub.get(subCancelThenNew.id).push.data.payload).type,
    ).toBe("new")
  })

  it("does not duplicate already-completed pushes when a partial addBulk failure rolls back the drain transaction", async () => {
    const connection = { url: constants.REDIS_URL }
    const prefix = `test-drain-dedup-${randomUUID()}`
    const queue = new Queue<SendPushJobData>(NOTIFICATIONS_QUEUE, {
      connection,
      prefix,
    })
    const deliveredSubscriptionIds: string[] = []
    const worker = new Worker<SendPushJobData>(
      NOTIFICATIONS_QUEUE,
      async (job) => {
        deliveredSubscriptionIds.push(job.data.subscriptionId)
      },
      { connection, prefix, concurrency: 10 },
    )

    try {
      const calendar = await calendarFactory().create()
      const subscriptions = await Promise.all([
        createSubscription(calendar),
        createSubscription(calendar),
        createSubscription(calendar),
      ])
      for (const subscription of subscriptions) {
        await createOutboxRow(
          subscription.id,
          calendar.id,
          changeWithNewEvent("partial-fail"),
        )
      }

      const waitUntilIdle = async () => {
        for (;;) {
          const { waiting, active, delayed, prioritized } =
            await queue.getJobCounts()
          if (waiting + active + delayed + prioritized === 0) break
          await new Promise((resolve) => setTimeout(resolve, 20))
        }
      }

      // First attempt: first 2 jobs reach Redis and complete (deleted via
      // removeOnComplete: true), then the pipeline fails before the 3rd job.
      addBulk
        .mockImplementationOnce(async (jobs: QueueBulkJob[]) => {
          await queue.addBulk(jobs.slice(0, 2))
          await waitUntilIdle()
          throw new Error("Redis pipeline mid-batch disconnect")
        })
        .mockImplementationOnce(async (jobs: QueueBulkJob[]) => {
          await queue.addBulk(jobs)
        })

      await expect(
        service.drain(NotificationFrequency.IMMEDIATELY),
      ).rejects.toThrow("Redis pipeline mid-batch disconnect")

      // PostgreSQL transaction rolled back: all 3 outbox rows survive.
      expect(await outboxCount()).toBe(3)
      expect(deliveredSubscriptionIds).toHaveLength(2)

      // Replay drain: BullMQ deduplication suppresses the 2 already-completed
      // jobs (despite removeOnComplete: true) and delivers only the missing 3rd.
      await service.drain(NotificationFrequency.IMMEDIATELY)
      await waitUntilIdle()

      expect(await outboxCount()).toBe(0)
      expect(deliveredSubscriptionIds.sort()).toEqual(
        subscriptions.map(({ id }) => id).sort(),
      )
    } finally {
      await worker.close()
      await queue.obliterate({ force: true })
      await queue.close()
    }
  })

  it("derives orderingKey from horizon-filtered contributing rows so an out-of-horizon later row cannot bump an older event above a newer cancellation", async () => {
    const calendar = await calendarFactory().create()
    const subscription = await createSubscription(calendar, { nbDaysAhead: 7 })
    const start = soon()
    const eventX = {
      uid: "event-x",
      title: "Cours X",
      location: "Salle 1",
      startsAt: start,
      endsAt: start,
    }
    const farStart = addDays(new Date(), 30)
    const eventFar = {
      uid: "event-far",
      title: "Cours Loin",
      location: "Salle 99",
      startsAt: farStart,
      endsAt: farStart,
    }

    const t1 = new Date("2026-10-01T10:00:00.000Z")
    const t2 = new Date("2026-10-01T10:05:00.000Z")
    const t3 = new Date("2026-10-01T10:10:00.000Z")

    const newXLog = await calendarLogFactory()
      .calendar(calendar.id)
      .transient({
        calendarChange: {
          oldItems: [],
          newItems: [eventX],
          changedItems: [],
        },
      })
      .create()
    const farLog = await calendarLogFactory()
      .calendar(calendar.id)
      .transient({
        calendarChange: {
          oldItems: [],
          newItems: [eventFar],
          changedItems: [],
        },
      })
      .create()
    const cancelXLog = await calendarLogFactory()
      .calendar(calendar.id)
      .transient({
        calendarChange: {
          oldItems: [eventX],
          newItems: [],
          changedItems: [],
        },
      })
      .create()

    // Batch 1 contains in-horizon event-x (T1) plus out-of-horizon event-far (T3).
    await dataSource.getRepository(SubscriberCalendarLog).save([
      {
        subscriptionId: subscription.id,
        calendarLogId: newXLog.id,
        frequency: NotificationFrequency.IMMEDIATELY,
        createdAt: t1,
      },
      {
        subscriptionId: subscription.id,
        calendarLogId: farLog.id,
        frequency: NotificationFrequency.IMMEDIATELY,
        createdAt: t3,
      },
    ])

    await service.drain(NotificationFrequency.IMMEDIATELY)
    expect(addBulk).toHaveBeenCalledTimes(1)
    const [[firstBatchJob]] = addBulk.mock.calls[0]
    expect(JSON.parse(firstBatchJob.data.push.data.payload).type).toBe("new")

    // Batch 2 contains the genuinely newer cancellation of event-x (T2, between T1 and T3).
    await dataSource.getRepository(SubscriberCalendarLog).save({
      subscriptionId: subscription.id,
      calendarLogId: cancelXLog.id,
      frequency: NotificationFrequency.IMMEDIATELY,
      createdAt: t2,
    })

    await service.drain(NotificationFrequency.IMMEDIATELY)
    expect(addBulk).toHaveBeenCalledTimes(2)
    const [[secondBatchJob]] = addBulk.mock.calls[1]
    expect(JSON.parse(secondBatchJob.data.push.data.payload).type).toBe(
      "cancel",
    )

    // Out-of-horizon row at T3 must not have inflated Batch 1's orderingKey above T2.
    expect(
      firstBatchJob.data.orderingKey < secondBatchJob.data.orderingKey,
    ).toBe(true)

    // Delivering Batch 1 first must NOT cause the coordinator to reject Batch 2's cancel.
    const coordinator = new PushDeliveryCoordinator()
    const delivered: string[] = []
    await coordinator.runOrderedDelivery(
      {
        subscriptionId: subscription.id,
        scopeKey: firstBatchJob.data.push.collapseId,
        orderingKey: firstBatchJob.data.orderingKey,
      },
      async () => {
        delivered.push("new")
        return true
      },
    )
    await coordinator.runOrderedDelivery(
      {
        subscriptionId: subscription.id,
        scopeKey: secondBatchJob.data.push.collapseId,
        orderingKey: secondBatchJob.data.orderingKey,
      },
      async () => {
        delivered.push("cancel")
        return true
      },
    )
    expect(delivered).toEqual(["new", "cancel"])
  })
})
