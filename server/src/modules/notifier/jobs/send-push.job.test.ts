import { NestExpressApplication } from "@nestjs/platform-express"
import { Job } from "bullmq"
import * as constants from "config/constants"
import { NotifyOptions } from "modules/firebase/models/notify-options.model"
import { buildDailyRefreshPush } from "modules/notifier/notifiers/fcm-push-builder"
import { calendarFactory } from "modules/calendar/factories/calendar.factory"
import { FirebaseService } from "modules/firebase/services/firebase.service"
import { notificationSubscriptionFactory } from "modules/notification-subscription/factories/notification-subscription.factory"
import { FcmNotificationChannel } from "modules/notification-subscription/models/entities/fcm-notification-channel.entity"
import { NotificationSubscription } from "modules/notification-subscription/models/entities/notification-subscription.entity"
import {
  SendPushJobData,
  sendPushJobOptions,
} from "modules/notifier/jobs/send-push.constants"
import { SendPushJob } from "modules/notifier/jobs/send-push.job"
import { NotifierModule } from "modules/notifier/notifier.module"
import createTestApp from "test-utils/create-test-app"
import { DataSource } from "typeorm"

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
  })

  const createSubscription = async () => {
    const calendar = await calendarFactory().create()
    const subscription = await notificationSubscriptionFactory()
      .withCalendars([calendar])
      .create()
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

    afterEach(() => {
      jest.restoreAllMocks()
    })

    const send = async (push: NotifyOptions, params: Partial<Job> = {}) => {
      notify.mockResolvedValue("message-id")
      const { calendar, subscription } = await createSubscription()
      const token = subscription.fcmNotificationChannel.token
      const { data } = buildJob(subscription.id, token, [calendar.id])
      await job.process({ data: { ...data, push }, ...params } as Job)
      return notify.mock.calls.map(([, sent]) => sent)
    }

    it("starts the app while the setting is on", async () => {
      jest.replaceProperty(constants, "BACKGROUND_REFRESH_ENABLED", true)

      expect(await send({ ...alert, wakesApp: true })).toEqual([
        { ...alert, wakesApp: true },
      ])
    })

    it("sends the alert of before while the setting is off", async () => {
      expect(await send({ ...alert, wakesApp: true })).toEqual([alert])
    })

    it("sends the message of every day while the setting is on", async () => {
      jest.replaceProperty(constants, "BACKGROUND_REFRESH_ENABLED", true)

      expect(await send(buildDailyRefreshPush())).toEqual([
        { data: { action: "calendar_refresh" }, wakesApp: true },
      ])
    })

    it("drops the message of every day that waited while the setting was turned off", async () => {
      expect(await send(buildDailyRefreshPush())).toEqual([])
    })

    it("does not send the message of every day again when a server stopped during the send", async () => {
      jest.replaceProperty(constants, "BACKGROUND_REFRESH_ENABLED", true)

      expect(
        await send(buildDailyRefreshPush(), { stalledCounter: 1 }),
      ).toEqual([])
      expect(await send(alert, { stalledCounter: 1 })).toEqual([alert])
    })
  })

  it("is enqueued with retry options (3 attempts, exponential backoff)", () => {
    expect(sendPushJobOptions).toMatchObject({
      attempts: 3,
      backoff: { type: "exponential", delay: 60_000 },
    })
  })
})
