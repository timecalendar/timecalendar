import { randomUUID } from "node:crypto"
import { NestExpressApplication } from "@nestjs/platform-express"
import { Job } from "bullmq"
import * as constants from "config/constants"
import Redis from "ioredis"
import { NotifyOptions } from "modules/firebase/models/notify-options.model"
import {
  buildCalendarChangedPush,
  buildDailyRefreshPush,
} from "modules/notifier/notifiers/fcm-push-builder"
import { calendarFactory } from "modules/calendar/factories/calendar.factory"
import { FirebaseService } from "modules/firebase/services/firebase.service"
import { notificationSubscriptionFactory } from "modules/notification-subscription/factories/notification-subscription.factory"
import { FcmNotificationChannel } from "modules/notification-subscription/models/entities/fcm-notification-channel.entity"
import { NotificationSubscription } from "modules/notification-subscription/models/entities/notification-subscription.entity"
import { NotificationFrequency } from "modules/notification-subscription/models/notification-frequency.enum"
import { NotificationSubscriptionService } from "modules/notification-subscription/services/notification-subscription.service"
import {
  buildPushOrderingKey,
  SendPushJobData,
  sendPushJobOptions,
} from "modules/notifier/jobs/send-push.constants"
import { SendPushJob } from "modules/notifier/jobs/send-push.job"
import { NotifierModule } from "modules/notifier/notifier.module"
import { PushDeliveryCoordinator } from "modules/notifier/services/push-delivery-coordinator"
import createTestApp from "test-utils/create-test-app"
import { DataSource } from "typeorm"

const sendToFirebase = jest.fn()
jest.mock("config/firebase", () => ({
  messaging: () => ({ send: sendToFirebase }),
}))

const event = {
  uid: "event-1",
  title: "Cours",
  location: "B203",
  startsAt: new Date("2025-01-01T10:00:00.000Z"),
  endsAt: new Date("2025-01-01T11:00:00.000Z"),
}

describe("SendPushJob", () => {
  let app: NestExpressApplication
  let job: SendPushJob
  let dataSource: DataSource
  const notify = jest.fn()

  beforeAll(async () => {
    app = await createTestApp(
      { imports: [NotifierModule] },
      { overrides: [{ provide: FirebaseService, useValue: { notify } }] },
    )
    job = app.get(SendPushJob)
    dataSource = app.get(DataSource)
  })

  beforeEach(() => {
    notify.mockReset()
    sendToFirebase.mockReset()
  })

  const createSubscription = async (
    params: Partial<NotificationSubscription> = {},
  ) => {
    const calendar = await calendarFactory().create()
    const subscription = await notificationSubscriptionFactory()
      .withCalendars([calendar])
      .create(params)
    return { calendar, subscription }
  }

  const buildJob = (
    subscriptionId: string,
    token: string,
    calendarIds?: string[],
  ): Job<SendPushJobData> =>
    ({
      data: {
        subscriptionId,
        token,
        ...(calendarIds ? { calendarIds } : {}),
        push: {
          notification: { title: "t", body: "b" },
          data: { action: "calendar_changed" },
        },
      },
    }) as unknown as Job<SendPushJobData>

  it("makes one awaited FCM call and keeps the subscription active on success", async () => {
    notify.mockResolvedValue("message-id")
    const { calendar, subscription } = await createSubscription()
    const token = subscription.fcmNotificationChannel.token

    await job.process(buildJob(subscription.id, token, [calendar.id]))

    expect(notify).toHaveBeenCalledTimes(1)
    expect(notify).toHaveBeenCalledWith(token, {
      notification: { title: "t", body: "b" },
      data: { action: "calendar_changed" },
    })
    const reloaded = await dataSource
      .getRepository(NotificationSubscription)
      .findOneByOrFail({ id: subscription.id })
    expect(reloaded.isActive).toBe(true)
  })

  it("skips sending when the subscription was unsubscribed or deactivated before delivery", async () => {
    const { calendar, subscription } = await createSubscription()
    const token = subscription.fcmNotificationChannel.token
    await dataSource
      .getRepository(NotificationSubscription)
      .delete({ id: subscription.id })

    await expect(
      job.process(buildJob(subscription.id, token, [calendar.id])),
    ).resolves.toBeUndefined()

    expect(notify).not.toHaveBeenCalled()
  })

  it("skips sending when a source calendar was deleted before push delivery", async () => {
    const { calendar, subscription } = await createSubscription()
    const token = subscription.fcmNotificationChannel.token
    await dataSource.query(`DELETE FROM "calendar" WHERE "id" = $1`, [
      calendar.id,
    ])

    await expect(
      job.process(buildJob(subscription.id, token, [calendar.id])),
    ).resolves.toBeUndefined()

    expect(notify).not.toHaveBeenCalled()
  })

  it("skips sending when a queued job lacks source calendarIds (fail closed)", async () => {
    const { subscription } = await createSubscription()
    const token = subscription.fcmNotificationChannel.token

    await expect(
      job.process(buildJob(subscription.id, token)),
    ).resolves.toBeUndefined()

    expect(notify).not.toHaveBeenCalled()
  })

  it("hard-deletes the subscription and its FCM channel on an invalid token without throwing", async () => {
    notify.mockResolvedValue(null)
    const { calendar, subscription } = await createSubscription()
    const token = subscription.fcmNotificationChannel.token

    await expect(
      job.process(buildJob(subscription.id, token, [calendar.id])),
    ).resolves.toBeUndefined()

    const reloaded = await dataSource
      .getRepository(NotificationSubscription)
      .findOneBy({ id: subscription.id })
    expect(reloaded).toBeNull()

    const remainingChannels = await dataSource
      .getRepository(FcmNotificationChannel)
      .count({ where: { notificationSubscription: { id: subscription.id } } })
    expect(remainingChannels).toBe(0)
  })

  it("rethrows transient FCM failures so BullMQ retries", async () => {
    notify.mockRejectedValue(new Error("FCM unavailable"))
    const { calendar, subscription } = await createSubscription()
    const token = subscription.fcmNotificationChannel.token

    await expect(
      job.process(buildJob(subscription.id, token, [calendar.id])),
    ).rejects.toThrow("FCM unavailable")

    const reloaded = await dataSource
      .getRepository(NotificationSubscription)
      .findOneByOrFail({ id: subscription.id })
    expect(reloaded.isActive).toBe(true)
  })

  describe("for a phone that refreshes in the background", () => {
    const alert: NotifyOptions = {
      notification: { title: "t", body: "b" },
      data: { action: "calendar_changed" },
    }
    const silent = buildDailyRefreshPush()

    beforeEach(() => {
      notify.mockResolvedValue("message-id")
      jest.replaceProperty(constants, "BACKGROUND_REFRESH_ENABLED", true)
    })
    afterEach(() => {
      jest.restoreAllMocks()
    })

    const createJob = async (
      push: NotifyOptions,
      params: Partial<Job> = {},
    ) => {
      const { calendar, subscription } = await createSubscription({
        refreshesInBackground: true,
      })
      const token = subscription.fcmNotificationChannel.token
      const { data } = buildJob(subscription.id, token, [calendar.id])
      return { data: { ...data, push }, ...params } as Job<SendPushJobData>
    }
    const send = async (...jobs: Job<SendPushJobData>[]) => {
      for (const one of jobs) await job.process(one)
      return notify.mock.calls.map(([, sent]) => sent)
    }

    it("starts the app with an alert and with the message of every day", async () => {
      expect(
        await send(await createJob(alert), await createJob(silent)),
      ).toEqual([
        { ...alert, wakesApp: true },
        { ...silent, wakesApp: true },
      ])
    })

    it("sends only the alert when the setting was turned off after the jobs were made", async () => {
      const jobs = [await createJob(alert), await createJob(silent)]
      jest.replaceProperty(constants, "BACKGROUND_REFRESH_ENABLED", false)

      expect(await send(...jobs)).toEqual([alert])
    })

    it("sends only the alert when the phone stopped refreshing after the jobs were made", async () => {
      const jobs = [await createJob(alert), await createJob(silent)]
      for (const { data } of jobs)
        await app
          .get(NotificationSubscriptionService)
          .createOrUpdateSubscription({
            frequency: NotificationFrequency.IMMEDIATELY,
            nbDaysAhead: 7,
            isActive: true,
            calendarIds: data.calendarIds!,
            fcmToken: data.token,
          })

      expect(await send(...jobs)).toEqual([alert])
    })

    it("does not send the message of every day again when a server stopped during the send", async () => {
      const stalled = { stalledCounter: 1 }

      expect(
        await send(
          await createJob(silent, stalled),
          await createJob(alert, stalled),
        ),
      ).toEqual([{ ...alert, wakesApp: true }])
    })
  })

  // The messages of the server from before `refreshesInBackground`. Installed
  // apps read them: never update them to make a test pass.
  it.each([
    [
      "one change",
      ["cancel" as const],
      '{"notification":{"title":"Cours annulé","body":"Cours, mercredi 1 janvier de 11:00 à 12:00 (B203)"},"data":{"action":"calendar_changed","payload":"{\\"type\\":\\"cancel\\",\\"event\\":{\\"uid\\":\\"event-1\\",\\"title\\":\\"Cours\\",\\"location\\":\\"B203\\",\\"startsAt\\":\\"2025-01-01T10:00:00.000Z\\",\\"endsAt\\":\\"2025-01-01T11:00:00.000Z\\"}}"},"android":{"priority":"high","notification":{"tag":"event-1"}},"apns":{"headers":{"apns-priority":"10","apns-collapse-id":"event-1"},"payload":{"aps":{"threadId":"schedule"}}},"token":"frozen"}',
    ],
    [
      "a digest",
      ["edit" as const, "new" as const],
      '{"notification":{"title":"Emploi du temps mis à jour","body":"2 changements dans votre emploi du temps"},"data":{"action":"calendar_digest","count":"2"},"android":{"priority":"high","collapseKey":"schedule-digest","notification":{"tag":"schedule-digest"}},"apns":{"headers":{"apns-priority":"10","apns-collapse-id":"schedule-digest"},"payload":{"aps":{"threadId":"schedule"}}},"token":"frozen"}',
    ],
  ])(
    "sends the bytes from before the field for %s",
    async (_case, types, frozen) => {
      const setting = jest.replaceProperty(
        constants,
        "BACKGROUND_REFRESH_ENABLED",
        true,
      )
      const firebase = new FirebaseService({
        pushNotificationsCounter: { add: jest.fn() },
      })
      notify.mockImplementation((token: string, push: NotifyOptions) =>
        firebase.notify(token, push),
      )
      const { calendar, subscription } = await createSubscription()
      await dataSource
        .getRepository(FcmNotificationChannel)
        .update(subscription.fcmNotificationChannel.id, { token: "frozen" })
      const { data } = buildJob(subscription.id, "frozen", [calendar.id])
      const push = buildCalendarChangedPush({
        subscriptionId: subscription.id,
        changes: types.map((type) => ({ type, event })),
        locale: "fr",
        timezone: "Europe/Paris",
      })!

      await job.process({ data: { ...data, push } } as Job<SendPushJobData>)
      setting.restore()

      expect(JSON.stringify(sendToFirebase.mock.calls[0][0])).toBe(frozen)
    },
  )

  it("is enqueued with retry options (3 attempts, exponential backoff)", () => {
    expect(sendPushJobOptions).toMatchObject({
      attempts: 3,
      backoff: { type: "exponential", delay: 60_000 },
    })
  })

  describe("per-subscription delivery ordering under concurrent workers", () => {
    let coordinator: PushDeliveryCoordinator

    beforeEach(() => {
      coordinator = app.get(PushDeliveryCoordinator)
      coordinator.clearLocalStateForTesting()
    })

    const buildChangeJob = (
      subscriptionId: string,
      token: string,
      calendarId: string,
      type: "new" | "cancel",
      orderingKey: string,
      uid = "event-1",
    ): Job<SendPushJobData> =>
      ({
        data: {
          subscriptionId,
          token,
          calendarIds: [calendarId],
          orderingKey,
          push: buildCalendarChangedPush({
            subscriptionId,
            changes: [{ type, event: { ...event, uid } }],
            locale: "fr",
            timezone: "Europe/Paris",
          })!,
        },
      }) as unknown as Job<SendPushJobData>

    it("serializes overlapping batches so cancel always lands after a slow in-flight new", async () => {
      const { calendar, subscription } = await createSubscription()
      const token = subscription.fcmNotificationChannel.token
      const deliveredTypes: string[] = []
      let releaseFirst!: () => void
      let firstStarted!: () => void
      const firstInFlight = new Promise<void>((resolve) => {
        firstStarted = resolve
      })

      notify.mockImplementation(async (_t: string, push: NotifyOptions) => {
        const changeType = JSON.parse(push.data!.payload).type as string
        if (changeType === "new") {
          firstStarted()
          await new Promise<void>((resolve) => {
            releaseFirst = resolve
          })
        }
        deliveredTypes.push(changeType)
        return "message-id"
      })

      const olderNew = buildChangeJob(
        subscription.id,
        token,
        calendar.id,
        "new",
        buildPushOrderingKey("1767085200000000", "1767085100000000"),
      )
      const newerCancel = buildChangeJob(
        subscription.id,
        token,
        calendar.id,
        "cancel",
        buildPushOrderingKey("1767085205000000", "1767085105000000"),
      )

      const firstPromise = job.process(olderNew)
      await firstInFlight
      const secondPromise = job.process(newerCancel)

      // Even while `new` is delayed in flight, `cancel` waits rather than
      // racing ahead and later getting overwritten by `new`.
      await new Promise((resolve) => setTimeout(resolve, 30))
      expect(deliveredTypes).toEqual([])

      releaseFirst()
      await Promise.all([firstPromise, secondPromise])

      expect(deliveredTypes).toEqual(["new", "cancel"])
    })

    it("drops a delayed or retried older new after a newer cancel was already delivered", async () => {
      const { calendar, subscription } = await createSubscription()
      const token = subscription.fcmNotificationChannel.token
      const deliveredTypes: string[] = []

      notify.mockImplementation(async (_t: string, push: NotifyOptions) => {
        const changeType = JSON.parse(push.data!.payload).type as string
        deliveredTypes.push(changeType)
        return "message-id"
      })

      const olderNew = buildChangeJob(
        subscription.id,
        token,
        calendar.id,
        "new",
        buildPushOrderingKey("1767085200000000", "1767085100000000"),
      )
      const newerCancel = buildChangeJob(
        subscription.id,
        token,
        calendar.id,
        "cancel",
        buildPushOrderingKey("1767085205000000", "1767085105000000"),
      )

      // Simulate newer batch completing while the older batch was delayed or retrying.
      await job.process(newerCancel)
      await job.process(olderNew)

      expect(deliveredTypes).toEqual(["cancel"])
    })

    it("still delivers an older change for a different event uid after a newer unrelated event", async () => {
      const { calendar, subscription } = await createSubscription()
      const token = subscription.fcmNotificationChannel.token
      const deliveredUids: string[] = []

      notify.mockImplementation(async (_t: string, push: NotifyOptions) => {
        deliveredUids.push(push.collapseId!)
        return "message-id"
      })

      const olderEvent1 = buildChangeJob(
        subscription.id,
        token,
        calendar.id,
        "new",
        buildPushOrderingKey("1767085200000000", "1767085100000000"),
        "event-1",
      )
      const newerEvent2 = buildChangeJob(
        subscription.id,
        token,
        calendar.id,
        "new",
        buildPushOrderingKey("1767085205000000", "1767085105000000"),
        "event-2",
      )

      await job.process(newerEvent2)
      await job.process(olderEvent1)

      expect(deliveredUids).toEqual(["event-2", "event-1"])
    })

    it("does not let a newer unrelated digest suppress a retried cancellation for an individual event", async () => {
      const { calendar, subscription } = await createSubscription()
      const token = subscription.fcmNotificationChannel.token
      const deliveredActions: string[] = []

      notify.mockImplementation(async (_t: string, push: NotifyOptions) => {
        deliveredActions.push(push.data!.action)
        return "message-id"
      })

      const newerDigest: Job<SendPushJobData> = {
        data: {
          subscriptionId: subscription.id,
          token,
          calendarIds: [calendar.id],
          orderingKey: buildPushOrderingKey(
            "1767085210000000",
            "1767085110000000",
          ),
          push: buildCalendarChangedPush({
            subscriptionId: subscription.id,
            changes: [
              { type: "new", event: { ...event, uid: "event-Y" } },
              { type: "edit", event: { ...event, uid: "event-Z" } },
            ],
            locale: "fr",
            timezone: "Europe/Paris",
          })!,
        },
      } as unknown as Job<SendPushJobData>

      const retriedCancelX = buildChangeJob(
        subscription.id,
        token,
        calendar.id,
        "cancel",
        buildPushOrderingKey("1767085200000000", "1767085100000000"),
        "event-X",
      )

      const olderDigest: Job<SendPushJobData> = {
        data: {
          subscriptionId: subscription.id,
          token,
          calendarIds: [calendar.id],
          orderingKey: buildPushOrderingKey(
            "1767085190000000",
            "1767085090000000",
          ),
          push: buildCalendarChangedPush({
            subscriptionId: subscription.id,
            changes: [
              { type: "new", event: { ...event, uid: "event-A" } },
              { type: "new", event: { ...event, uid: "event-B" } },
            ],
            locale: "fr",
            timezone: "Europe/Paris",
          })!,
        },
      } as unknown as Job<SendPushJobData>

      await job.process(newerDigest)
      await job.process(retriedCancelX)
      await job.process(olderDigest)

      // The newer digest must NOT suppress the retried cancellation for event-X,
      // while it still suppresses an older digest sharing the digest collapse scope.
      expect(deliveredActions).toEqual(["calendar_digest", "calendar_changed"])
    })

    it("enforces ordering and rejects stale deliveries across separate replicas via Redis", async () => {
      const redis = new Redis(constants.REDIS_URL)
      const keyPrefix = `test-push-order-${randomUUID()}:`
      const replica1Coordinator = new PushDeliveryCoordinator()
      const replica2Coordinator = new PushDeliveryCoordinator()
      replica1Coordinator.setRedisClientForTesting(redis, keyPrefix)
      replica2Coordinator.setRedisClientForTesting(redis, keyPrefix)

      const subscriptionService = app.get(NotificationSubscriptionService)
      const replica1Job = new SendPushJob(
        { notify } as unknown as FirebaseService,
        subscriptionService,
        replica1Coordinator,
      )
      const replica2Job = new SendPushJob(
        { notify } as unknown as FirebaseService,
        subscriptionService,
        replica2Coordinator,
      )

      try {
        const { calendar, subscription } = await createSubscription()
        const token = subscription.fcmNotificationChannel.token
        const deliveredTypes: string[] = []
        notify.mockImplementation(async (_t: string, push: NotifyOptions) => {
          deliveredTypes.push(JSON.parse(push.data!.payload).type as string)
          return "message-id"
        })

        const olderNew = buildChangeJob(
          subscription.id,
          token,
          calendar.id,
          "new",
          buildPushOrderingKey("1767085200000000", "1767085100000000"),
        )
        const newerCancel = buildChangeJob(
          subscription.id,
          token,
          calendar.id,
          "cancel",
          buildPushOrderingKey("1767085205000000", "1767085105000000"),
        )

        // Replica 1 delivers `cancel`, then Replica 2 (empty local cache) sees
        // the delayed older `new` and drops it via the shared Redis watermark.
        await replica1Job.process(newerCancel)
        await replica2Job.process(olderNew)

        expect(deliveredTypes).toEqual(["cancel"])
      } finally {
        const keys = await redis.keys(`${keyPrefix}*`)
        if (keys.length > 0) await redis.del(...keys)
        await redis.quit()
      }
    })
  })
})
