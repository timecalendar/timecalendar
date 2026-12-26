import { randomUUID } from "node:crypto"
import { QueueService, SharedQueueModule } from "@lyrolab/nest-shared/queue"
import { BullModule } from "@nestjs/bullmq"
import { NestExpressApplication } from "@nestjs/platform-express"
import { Test, type TestingModule } from "@nestjs/testing"
import { JobsOptions, Queue, QueueEvents } from "bullmq"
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
  DAILY_REFRESH_JOB,
  DAILY_REFRESH_PAGE_SIZE,
  DAILY_REFRESH_SPREAD_MS,
  DailyRefreshJob,
} from "modules/notifier/jobs/daily-refresh.job"
import {
  SEND_PUSH_JOB,
  SendPushJobData,
} from "modules/notifier/jobs/send-push.constants"
import { SendPushJob } from "modules/notifier/jobs/send-push.job"
import { NotifierModule } from "modules/notifier/notifier.module"
import createTestApp from "test-utils/create-test-app"

type Added = { name: string; data: SendPushJobData; opts: JobsOptions }

beforeEach(() => {
  jest.replaceProperty(constants, "BACKGROUND_REFRESH_ENABLED", true)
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
    await app.get(DailyRefreshJob).process()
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
        name: SEND_PUSH_JOB,
        data: {
          subscriptionId: expected.id,
          token: expected.fcmNotificationChannel.token,
          calendarIds: expect.arrayContaining(
            expected.calendars.map(({ id }) => id),
          ),
          push: { data: { action: "calendar_refresh" }, wakesApp: true },
        },
      }),
    ])
    expect(added[0].data.calendarIds).toHaveLength(2)
  })

  it("leaves out a deleted calendar, so that the sending job keeps the message", async () => {
    const kept = await calendarFactory().create()
    await subscribe({ refreshesInBackground: true }, [
      Promise.resolve(kept),
      calendarFactory().create({ deletedAt: subMinutes(new Date(), 1) }),
    ])

    const [{ data }] = await run()

    expect(data.calendarIds).toEqual([kept.id])
  })

  it("are none while the setting is off", async () => {
    await subscribe({ refreshesInBackground: true })
    jest.replaceProperty(constants, "BACKGROUND_REFRESH_ENABLED", false)

    expect(await run()).toEqual([])
  })
})

/** Two servers, with the real queue and workers, in Redis. */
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
        {
          provide: NotificationSubscriptionService,
          useValue: {
            findRefreshingInBackground,
            isSubscriptionActiveWithToken: async () => true,
          },
        },
        {
          provide: FirebaseService,
          useValue: {
            notify: async (token: string) => {
              sent.push(token)
              return "message-id"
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
        token: `token-${index}`,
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
    servers = [await startServer(), await startServer()]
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
  const isSentWithoutWaiting = () =>
    jest.spyOn(Math, "random").mockReturnValue(0)

  it("is not sent again by a run after the first messages left", async () => {
    isSentWithoutWaiting()

    await runOnce()
    await waitUntilIdle()
    await Promise.all([runOnce(), runOnce()])
    await waitUntilIdle()

    expect(sent.sort()).toEqual(everyToken)
  })

  it("reaches every phone once when a run stops in the middle", async () => {
    isSentWithoutWaiting()
    jest.spyOn(console, "error").mockImplementation()
    findRefreshingInBackground
      .mockImplementationOnce(async () =>
        phones.slice(0, DAILY_REFRESH_PAGE_SIZE),
      )
      .mockRejectedValueOnce(new Error("the server stopped"))

    await expect(runOnce()).rejects.toThrow("the server stopped")
    await waitUntilIdle()
    expect(sent).toHaveLength(DAILY_REFRESH_PAGE_SIZE)
    await runOnce()
    await waitUntilIdle()

    expect(sent.sort()).toEqual(everyToken)
  })

  it("is spread over an hour", async () => {
    await runOnce()

    const delays = (await queue.getDelayed()).map(({ delay }) => delay)
    const minutes = new Set(delays.map((delay) => Math.floor(delay / 60_000)))
    expect(delays.length).toBeGreaterThan(phones.length - 20)
    expect(Math.max(...delays)).toBeLessThan(DAILY_REFRESH_SPREAD_MS)
    expect(minutes.size).toBeGreaterThan(50)
  })
})
