import { NestExpressApplication } from "@nestjs/platform-express"
import { Job } from "bullmq"
import * as constants from "config/constants"
import { calendarFactory } from "modules/calendar/factories/calendar.factory"
import { FirebaseService } from "modules/firebase/services/firebase.service"
import { notificationSubscriptionFactory } from "modules/notification-subscription/factories/notification-subscription.factory"
import { FcmNotificationChannel } from "modules/notification-subscription/models/entities/fcm-notification-channel.entity"
import { NotificationSubscription } from "modules/notification-subscription/models/entities/notification-subscription.entity"
import { SendPushBatchJob } from "modules/notifier/jobs/send-push-batch.job"
import { SendPushBatchJobData } from "modules/notifier/jobs/send-push.constants"
import { NotifierModule } from "modules/notifier/notifier.module"
import { buildDailyRefreshPush } from "modules/notifier/notifiers/fcm-push-builder"
import createTestApp from "test-utils/create-test-app"
import { DataSource } from "typeorm"

describe("SendPushBatchJob", () => {
  let app: NestExpressApplication
  let job: SendPushBatchJob
  let dataSource: DataSource
  const sendMulticast = jest.fn()

  beforeAll(async () => {
    app = await createTestApp(
      { imports: [NotifierModule] },
      {
        overrides: [
          {
            provide: FirebaseService,
            useValue: { notify: jest.fn(), sendMulticast },
          },
        ],
      },
    )
    job = app.get(SendPushBatchJob)
    dataSource = app.get(DataSource)
  })

  beforeEach(() => {
    sendMulticast.mockReset()
    jest.replaceProperty(constants, "BACKGROUND_REFRESH_ENABLED", true)
  })

  afterEach(() => {
    jest.restoreAllMocks()
  })

  it("revalidates a batch in one query, sends one multicast, and hard-deletes dead tokens", async () => {
    const calendar = await calendarFactory().create()
    const active = await notificationSubscriptionFactory()
      .withCalendars([calendar])
      .create({ refreshesInBackground: true })
    const dead = await notificationSubscriptionFactory()
      .withCalendars([calendar])
      .create({ refreshesInBackground: true })
    const inactive = await notificationSubscriptionFactory()
      .withCalendars([calendar])
      .create({ refreshesInBackground: true, isActive: false })

    sendMulticast.mockResolvedValue({
      successTokens: [active.fcmNotificationChannel.token],
      invalidTokens: [dead.fcmNotificationChannel.token],
      failedTokens: [],
    })

    await job.process({
      data: {
        recipients: [
          {
            subscriptionId: active.id,
            token: active.fcmNotificationChannel.token,
            calendarIds: [calendar.id],
          },
          {
            subscriptionId: dead.id,
            token: dead.fcmNotificationChannel.token,
            calendarIds: [calendar.id],
          },
          {
            subscriptionId: inactive.id,
            token: inactive.fcmNotificationChannel.token,
            calendarIds: [calendar.id],
          },
          {
            // Missing calendarIds -> fail closed
            subscriptionId: active.id,
            token: active.fcmNotificationChannel.token,
          },
        ],
        push: buildDailyRefreshPush(),
      },
    } as unknown as Job<SendPushBatchJobData>)

    expect(sendMulticast).toHaveBeenCalledTimes(1)
    expect(sendMulticast).toHaveBeenCalledWith(
      [active.fcmNotificationChannel.token, dead.fcmNotificationChannel.token],
      { ...buildDailyRefreshPush(), wakesApp: true },
    )

    expect(
      await dataSource
        .getRepository(NotificationSubscription)
        .findOneBy({ id: active.id }),
    ).not.toBeNull()
    expect(
      await dataSource
        .getRepository(NotificationSubscription)
        .findOneBy({ id: dead.id }),
    ).toBeNull()
    expect(
      await dataSource
        .getRepository(FcmNotificationChannel)
        .count({ where: { notificationSubscription: { id: dead.id } } }),
    ).toBe(0)
  })

  it("skips stalled silent batches and expired sendBefore batches", async () => {
    const calendar = await calendarFactory().create()
    const sub = await notificationSubscriptionFactory()
      .withCalendars([calendar])
      .create({ refreshesInBackground: true })

    await job.process({
      stalledCounter: 1,
      data: {
        recipients: [
          {
            subscriptionId: sub.id,
            token: sub.fcmNotificationChannel.token,
            calendarIds: [calendar.id],
          },
        ],
        push: buildDailyRefreshPush(),
      },
    } as unknown as Job<SendPushBatchJobData>)

    await job.process({
      stalledCounter: 0,
      data: {
        recipients: [
          {
            subscriptionId: sub.id,
            token: sub.fcmNotificationChannel.token,
            calendarIds: [calendar.id],
          },
        ],
        push: buildDailyRefreshPush(),
        sendBefore: Date.now() - 1000,
      },
    } as unknown as Job<SendPushBatchJobData>)

    expect(sendMulticast).not.toHaveBeenCalled()
  })

  it("cleans up dead tokens and still surfaces operational failures on silent multicast batches", async () => {
    const calendar = await calendarFactory().create()
    const dead = await notificationSubscriptionFactory()
      .withCalendars([calendar])
      .create({ refreshesInBackground: true })
    const failed = await notificationSubscriptionFactory()
      .withCalendars([calendar])
      .create({ refreshesInBackground: true })

    const operationalError = Object.assign(
      new Error("FCM mismatched credential"),
      { code: "messaging/mismatched-credential" },
    )
    sendMulticast.mockResolvedValue({
      successTokens: [],
      invalidTokens: [dead.fcmNotificationChannel.token],
      failedTokens: [
        { token: failed.fcmNotificationChannel.token, error: operationalError },
      ],
    })

    await expect(
      job.process({
        stalledCounter: 0,
        data: {
          recipients: [
            {
              subscriptionId: dead.id,
              token: dead.fcmNotificationChannel.token,
              calendarIds: [calendar.id],
            },
            {
              subscriptionId: failed.id,
              token: failed.fcmNotificationChannel.token,
              calendarIds: [calendar.id],
            },
          ],
          push: buildDailyRefreshPush(),
        },
      } as unknown as Job<SendPushBatchJobData>),
    ).rejects.toThrow("FCM mismatched credential")

    // Invalid token was still hard-deleted before surfacing the operational failure
    expect(
      await dataSource
        .getRepository(NotificationSubscription)
        .findOneBy({ id: dead.id }),
    ).toBeNull()
    // Operational failure did not delete the healthy subscription
    expect(
      await dataSource
        .getRepository(NotificationSubscription)
        .findOneBy({ id: failed.id }),
    ).not.toBeNull()
  })
})
