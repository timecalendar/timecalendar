import { randomUUID } from "node:crypto"
import { QueueService, SharedQueueModule } from "@lyrolab/nest-shared/queue"
import { BullModule } from "@nestjs/bullmq"
import { NestExpressApplication } from "@nestjs/platform-express"
import { Test, type TestingModule } from "@nestjs/testing"
import { Job, JobsOptions, Queue, QueueEvents } from "bullmq"
import * as constants from "config/constants"
import { NOTIFICATIONS_QUEUE, QUEUE_DEFINITIONS } from "config/queues"
import { subMinutes } from "date-fns"
import { calendarFactory } from "modules/calendar/factories/calendar.factory"
import { FirebaseService } from "modules/firebase/services/firebase.service"
import { notificationSubscriptionFactory } from "modules/notification-subscription/factories/notification-subscription.factory"
import { NotificationSubscription } from "modules/notification-subscription/models/entities/notification-subscription.entity"
import { BackgroundSubscription } from "modules/notification-subscription/repositories/notification-subscription.repository"
import { NotificationSubscriptionService } from "modules/notification-subscription/services/notification-subscription.service"
import {
  DAILY_REFRESH_BATCH_SIZE,
  DAILY_REFRESH_JOB,
  DAILY_REFRESH_PAGE_SIZE,
  DailyRefreshJob,
} from "modules/notifier/jobs/daily-refresh.job"
import {
  SEND_PUSH_BATCH_JOB,
  SEND_PUSH_JOB,
  SendPushBatchJobData,
  SendPushJobData,
} from "modules/notifier/jobs/send-push.constants"
import { SendPushBatchJob } from "modules/notifier/jobs/send-push-batch.job"
import { SendPushJob } from "modules/notifier/jobs/send-push.job"
import { NotifierModule } from "modules/notifier/notifier.module"
import { now } from "modules/shared/dates/now"
import createTestApp from "test-utils/create-test-app"

// Only the clock of the jobs: Redis and BullMQ keep the real one.
jest.mock("modules/shared/dates/now")
const itIs = (time: string) =>
  jest.mocked(now).mockImplementation(() => new Date(time))

type Added = { name: string; data: SendPushBatchJobData; opts: JobsOptions }

beforeEach(() => {
  jest.replaceProperty(constants, "BACKGROUND_REFRESH_ENABLED", true)
  itIs("2026-12-26T04:00:00Z")
})
afterEach(() => {
  jest.restoreAllMocks()
})

describe("the phones of the daily message", () => {
  let app: NestExpressApplication
  const addBulk = jest.fn()

  beforeAll(async () => {
    app = await createTestApp(
      { imports: [NotifierModule] },
      {
        overrides: [{ provide: QueueService, useValue: { addBulk } }],
      },
    )
  })
  beforeEach(() => {
    addBulk.mockReset()
  })

  const run = async (): Promise<Added[]> => {
    await app.get(DailyRefreshJob).process({ data: {} } as Job)
    return addBulk.mock.calls.flatMap(([jobs]) => jobs)
  }
  const subscribe = async (
    params: Partial<NotificationSubscription>,
    calendars = [calendarFactory().create()],
  ) =>
    notificationSubscriptionFactory()
      .withCalendars(await Promise.all(calendars))
      .create(params)

  it("are those that refresh in the background and have notifications on", async () => {
    const expected = await subscribe({ refreshesInBackground: true }, [
      calendarFactory().create(),
      calendarFactory().create(),
    ])
    await subscribe({})
    await subscribe({ refreshesInBackground: true, isActive: false })
    await subscribe({ refreshesInBackground: true }, [])

    const added = await run()

    expect(added).toEqual([
      expect.objectContaining({
        name: SEND_PUSH_BATCH_JOB,
        data: {
          recipients: [
            {
              subscriptionId: expected.id,
              token: expected.fcmNotificationChannel.token,
              calendarIds: expect.arrayContaining(
                expected.calendars.map(({ id }) => id),
              ),
            },
          ],
          push: { data: { action: "calendar_refresh" } },
          sendBefore: Date.parse("2026-12-26T05:00:00Z"),
        },
      }),
    ])
    expect(added[0].data.recipients[0].calendarIds).toHaveLength(2)
  })

  it("leaves out a deleted calendar, so that the sending job keeps the message", async () => {
    const kept = await calendarFactory().create()
    await subscribe({ refreshesInBackground: true }, [
      Promise.resolve(kept),
      calendarFactory().create({ deletedAt: subMinutes(new Date(), 1) }),
    ])

    const [{ data }] = await run()

    expect(data.recipients[0].calendarIds).toEqual([kept.id])
  })

  it.each([
    ["the first run", "04:00:00", 0, 60],
    ["a clock that is a little early", "03:59:00", 1, 61],
    ["the second run", "04:30:00", 0, 30],
    ["a late run", "04:59:00", 0, 1],
  ])(
    "all get theirs between 4:00 and 5:00 with %s",
    async (_case, time, first, last) => {
      await subscribe({ refreshesInBackground: true })
      itIs(`2026-12-26T${time}Z`)
      const random = jest.spyOn(Math, "random")

      random.mockReturnValue(0)
      await run()
      random.mockReturnValue(1)
      const delays = (await run()).map(({ opts }) => opts.delay! / 60_000)

      expect(delays).toEqual([first, last])
    },
  )

  it("are none after 5:00", async () => {
    await subscribe({ refreshesInBackground: true })
    itIs("2026-12-26T05:00:00Z")

    expect(await run()).toEqual([])
  })

  it("are none while the setting is off", async () => {
    await subscribe({ refreshesInBackground: true })
    jest.replaceProperty(constants, "BACKGROUND_REFRESH_ENABLED", false)

    expect(await run()).toEqual([])
  })
})

/** With the real queue and workers, in Redis. */
describe("the daily message, sent once", () => {
  const connection = { url: constants.REDIS_URL }
  const prefix = `test-${randomUUID()}`
  const queue = new Queue(NOTIFICATIONS_QUEUE, { connection, prefix })
  const events = new QueueEvents(NOTIFICATIONS_QUEUE, { connection, prefix })
  let phones: BackgroundSubscription[]
  let everyToken: string[]
  const findRefreshingInBackground = jest.fn()
  const sent: string[] = []
  let servers: TestingModule[]

  const startServer = async () => {
    const server = await Test.createTestingModule({
      imports: [
        BullModule.forRoot({ connection, prefix }),
        SharedQueueModule.forRoot({ queues: QUEUE_DEFINITIONS }),
      ],
      providers: [
        DailyRefreshJob,
        SendPushJob,
        SendPushBatchJob,
        {
          provide: NotificationSubscriptionService,
          useValue: {
            findRefreshingInBackground,
            findActiveWithToken: async () => ({ refreshesInBackground: true }),
            findActiveWithTokens: async (
              items: Array<{ subscriptionId: string; token: string }>,
            ) =>
              new Map(
                items.map(({ subscriptionId, token }) => [
                  subscriptionId,
                  { token, refreshesInBackground: true },
                ]),
              ),
          },
        },
        {
          provide: FirebaseService,
          useValue: {
            notify: async (token: string) => {
              sent.push(token)
              return "message-id"
            },
            sendMulticast: async (tokens: string[]) => {
              sent.push(...tokens)
              return {
                successTokens: [...tokens],
                invalidTokens: [],
                failedTokens: [],
              }
            },
          },
        },
      ],
    }).compile()
    return server.init()
  }

  beforeEach(async () => {
    sent.length = 0
    // What was sent is remembered for a day, so each test has its own phones.
    const id = randomUUID()
    phones = Array.from(
      { length: DAILY_REFRESH_PAGE_SIZE + 100 },
      (_, index) => ({
        subscriptionId: `${id}-${String(index).padStart(4, "0")}`,
        token: `${id}-token-${index}`,
        calendarIds: ["calendar"],
      }),
    )
    everyToken = phones.map(({ token }) => token).sort()
    findRefreshingInBackground.mockImplementation(
      async (afterId: string | null, limit: number) =>
        phones
          .filter(({ subscriptionId }) => subscriptionId > (afterId ?? ""))
          .slice(0, limit),
    )
    await queue.obliterate({ force: true })
    servers = [await startServer()]
  })
  afterEach(async () => {
    await Promise.all(servers.map((server) => server.close()))
  })
  afterAll(async () => {
    await queue.obliterate({ force: true })
    await Promise.all([queue.close(), events.close()])
  })

  const runOnce = async () =>
    (await queue.add(DAILY_REFRESH_JOB, {})).waitUntilFinished(events, 9000)
  const waitUntilIdle = async () => {
    const waiting = async () => {
      const { delayed, waiting, prioritized, active } =
        await queue.getJobCounts()
      return delayed + waiting + prioritized + active
    }
    while ((await waiting()) > 0)
      await new Promise((resolve) => setTimeout(resolve, 20))
  }
  const waitUntilOnlyDelayed = async () => {
    while (
      (await queue.getJobCountByTypes("waiting", "prioritized", "active")) > 0
    )
      await new Promise((resolve) => setTimeout(resolve, 20))
  }
  const isSentWithoutWaiting = () =>
    jest.spyOn(Math, "random").mockReturnValue(0)

  it("is not sent again by a run after the first messages left", async () => {
    servers.push(await startServer())
    isSentWithoutWaiting()

    await runOnce()
    await waitUntilIdle()
    await Promise.all([runOnce(), runOnce()])
    await waitUntilIdle()

    expect(sent.sort()).toEqual(everyToken)
  })

  it("reaches every phone once when a page fails", async () => {
    isSentWithoutWaiting()
    jest.spyOn(console, "error").mockImplementation()
    findRefreshingInBackground
      .mockImplementationOnce(async () =>
        phones.slice(0, DAILY_REFRESH_PAGE_SIZE),
      )
      .mockRejectedValueOnce(new Error("the database is away"))

    await runOnce()
    await waitUntilIdle()

    expect(sent.sort()).toEqual(everyToken)
  })

  it("is not sent again to a phone that subscribed again", async () => {
    isSentWithoutWaiting()

    await runOnce()
    await waitUntilIdle()
    phones = phones.map((phone) => ({
      ...phone,
      subscriptionId: `again-${phone.subscriptionId}`,
    }))
    await runOnce()
    await waitUntilIdle()

    expect(sent.sort()).toEqual(everyToken)
  })

  it("of a night without a server is not sent beside the one of the next day", async () => {
    const random = jest.spyOn(Math, "random").mockReturnValue(0.5)
    await runOnce()
    await waitUntilOnlyDelayed()
    expect(await queue.getDelayedCount()).toBe(
      Math.ceil(phones.length / DAILY_REFRESH_BATCH_SIZE),
    )
    await Promise.all(servers.map((server) => server.close()))

    itIs("2026-12-27T04:00:00Z")
    servers = [await startServer()]
    await queue.promoteJobs()
    await waitUntilIdle()
    expect(sent).toEqual([])
    random.mockReturnValue(0)
    await runOnce()
    await waitUntilIdle()

    expect(sent.sort()).toEqual(everyToken)
  })

  it("lets an alert leave between two pages", async () => {
    const alert: SendPushJobData = {
      subscriptionId: "alert",
      token: "alert",
      calendarIds: ["calendar"],
      push: { notification: { title: "t", body: "b" } },
    }
    let sentBeforeTheSecondPage: string[] = []
    findRefreshingInBackground
      .mockImplementationOnce(async (_afterId, limit) => {
        await queue.add(SEND_PUSH_JOB, alert)
        return phones.slice(0, limit)
      })
      .mockImplementationOnce(async () => {
        sentBeforeTheSecondPage = [...sent]
        return []
      })

    await runOnce()
    await waitUntilOnlyDelayed()

    expect(sentBeforeTheSecondPage).toContain("alert")
  })

  it("is spread over an hour", async () => {
    await runOnce()
    await waitUntilOnlyDelayed()

    const delayed = await queue.getDelayed()
    const delays = delayed.map(({ delay }) => delay)
    const totalRecipients = delayed.reduce(
      (sum, job) =>
        sum + ((job.data as SendPushBatchJobData).recipients?.length ?? 0),
      0,
    )
    const minutes = new Set(delays.map((delay) => Math.floor(delay / 60_000)))
    expect(delayed.length).toBe(
      Math.ceil(phones.length / DAILY_REFRESH_BATCH_SIZE),
    )
    expect(totalRecipients).toBe(phones.length)
    expect(Math.max(...delays)).toBeLessThan(60 * 60_000)
    expect(minutes.size).toBeGreaterThanOrEqual(5)
  })

  it("keeps per-token claims intact when addBulk fails partway through so a retry never double-sends", async () => {
    isSentWithoutWaiting()
    const job = servers[0].get(DailyRefreshJob)
    const queueService = servers[0].get(QueueService)
    const realAddBulk = queueService.addBulk.bind(queueService)

    // Simulate a partial BullMQ pipeline failure: first batch is enqueued,
    // then addBulk throws.
    const addBulkSpy = jest
      .spyOn(queueService, "addBulk")
      .mockImplementationOnce(async (jobs) => {
        await realAddBulk(jobs.slice(0, 1))
        throw new Error("redis pipeline error on later batch")
      })

    try {
      await expect(job.process({ data: {} } as Job)).rejects.toThrow(
        "redis pipeline error on later batch",
      )
      await waitUntilIdle()

      // First batch was already delivered; its tokens must stay claimed.
      expect(sent).toHaveLength(DAILY_REFRESH_BATCH_SIZE)

      // A subsequent run (e.g. 04:30 retry) must NOT re-enqueue or double-send
      // any of the tokens that were already claimed on the failed page.
      addBulkSpy.mockRestore()
      await runOnce()
      await waitUntilIdle()

      // Every delivered token was sent at most once (zero duplicates).
      expect(new Set(sent).size).toBe(sent.length)
    } finally {
      addBulkSpy.mockRestore()
    }
  })
})
