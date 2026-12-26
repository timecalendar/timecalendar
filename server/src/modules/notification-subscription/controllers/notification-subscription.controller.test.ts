import { NestExpressApplication } from "@nestjs/platform-express"
import request from "lib/supertest"
import { calendarFactory } from "modules/calendar/factories/calendar.factory"
import { NotificationSubscriptionModule } from "modules/notification-subscription/notification-subscription.module"
import { FcmNotificationChannel } from "modules/notification-subscription/models/entities/fcm-notification-channel.entity"
import { NotificationSubscription } from "modules/notification-subscription/models/entities/notification-subscription.entity"
import { NotificationFrequency } from "modules/notification-subscription/models/notification-frequency.enum"
import { nanoid } from "nanoid"
import createTestApp from "test-utils/create-test-app"
import { DataSource } from "typeorm"

describe("NotificationSubscriptionController", () => {
  let app: NestExpressApplication

  beforeAll(async () => {
    app = await createTestApp({ imports: [NotificationSubscriptionModule] })
  })

  describe("PUT /notification-subscription", () => {
    it("creates a notification subscription successfully", async () => {
      const calendars = await calendarFactory().createList(2)
      const fcmToken = `fcm_${nanoid()}`

      await request(app)
        .put("/notification-subscription")
        .send({
          frequency: NotificationFrequency.DAILY,
          nbDaysAhead: 14,
          isActive: true,
          calendarIds: calendars.map((c) => c.id),
          fcmToken,
        })
        .expect(204)
    })

    it("updates an existing notification subscription", async () => {
      const calendars = await calendarFactory().createList(2)
      const fcmToken = `fcm_${nanoid()}`

      // Create initial subscription
      await request(app)
        .put("/notification-subscription")
        .send({
          frequency: NotificationFrequency.IMMEDIATELY,
          nbDaysAhead: 7,
          isActive: true,
          calendarIds: [calendars[0].id],
          fcmToken,
        })
        .expect(204)

      // Update the subscription
      await request(app)
        .put("/notification-subscription")
        .send({
          frequency: NotificationFrequency.HOURLY,
          nbDaysAhead: 21,
          isActive: false,
          calendarIds: calendars.map((c) => c.id),
          fcmToken,
        })
        .expect(204)
    })

    it("saves whether the phone refreshes in the background, false when absent", async () => {
      const calendar = await calendarFactory().create()
      const fcmToken = `fcm_${nanoid()}`
      const put = (fields: object) =>
        request(app)
          .put("/notification-subscription")
          .send({
            frequency: NotificationFrequency.DAILY,
            nbDaysAhead: 14,
            isActive: true,
            calendarIds: [calendar.id],
            fcmToken,
            ...fields,
          })
      const saved = async () => {
        const channel = await app
          .get(DataSource)
          .getRepository(FcmNotificationChannel)
          .findOneOrFail({
            where: { token: fcmToken },
            relations: { notificationSubscription: true },
          })
        return channel.notificationSubscription.refreshesInBackground
      }

      await put({}).expect(204)
      expect(await saved()).toBe(false)
      await put({ refreshesInBackground: true }).expect(204)
      expect(await saved()).toBe(true)
      // The student went back to a version that does not know the field.
      await put({}).expect(204)
      expect(await saved()).toBe(false)
      await put({ refreshesInBackground: "yes" }).expect(400)
      await put({ refreshesInBackground: null }).expect(400)
    })

    it("handles empty calendar IDs", async () => {
      const fcmToken = `fcm_${nanoid()}`

      await request(app)
        .put("/notification-subscription")
        .send({
          frequency: NotificationFrequency.DAILY,
          nbDaysAhead: 5,
          isActive: true,
          calendarIds: [],
          fcmToken,
        })
        .expect(204)
    })

    it("validates required fields", async () => {
      await request(app).put("/notification-subscription").send({}).expect(400)
    })

    it("accepts an explicit locale and timezone", async () => {
      const calendar = await calendarFactory().create()
      const fcmToken = `fcm_${nanoid()}`

      await request(app)
        .put("/notification-subscription")
        .send({
          frequency: NotificationFrequency.DAILY,
          nbDaysAhead: 7,
          isActive: true,
          calendarIds: [calendar.id],
          fcmToken,
          locale: "en",
          timezone: "America/Martinique",
        })
        .expect(204)

      const subscription = await app
        .get(DataSource)
        .getRepository(NotificationSubscription)
        .findOneOrFail({
          where: { fcmNotificationChannel: { token: fcmToken } },
        })
      expect(subscription.locale).toBe("en")
      expect(subscription.timezone).toBe("America/Martinique")
    })

    it("defaults locale and timezone when omitted", async () => {
      const fcmToken = `fcm_${nanoid()}`

      await request(app)
        .put("/notification-subscription")
        .send({
          frequency: NotificationFrequency.DAILY,
          nbDaysAhead: 7,
          isActive: true,
          calendarIds: [],
          fcmToken,
        })
        .expect(204)

      const subscription = await app
        .get(DataSource)
        .getRepository(NotificationSubscription)
        .findOneOrFail({
          where: { fcmNotificationChannel: { token: fcmToken } },
        })
      expect(subscription.locale).toBe("fr")
      expect(subscription.timezone).toBe("Europe/Paris")
    })

    it("rejects an unsupported locale", async () => {
      await request(app)
        .put("/notification-subscription")
        .send({
          frequency: NotificationFrequency.DAILY,
          nbDaysAhead: 7,
          isActive: true,
          calendarIds: [],
          fcmToken: `fcm_${nanoid()}`,
          locale: "de",
        })
        .expect(400)
    })

    it("rejects an invalid IANA timezone", async () => {
      await request(app)
        .put("/notification-subscription")
        .send({
          frequency: NotificationFrequency.DAILY,
          nbDaysAhead: 7,
          isActive: true,
          calendarIds: [],
          fcmToken: `fcm_${nanoid()}`,
          timezone: "Paris/Nowhere",
        })
        .expect(400)
    })
  })

  describe("POST /notification-subscription/unsubscribe", () => {
    it("hard-deletes the subscription and FCM channel for the given token", async () => {
      const calendar = await calendarFactory().create()
      const fcmToken = `fcm_${nanoid()}`
      const otherToken = `fcm_${nanoid()}`

      await request(app)
        .put("/notification-subscription")
        .send({
          frequency: NotificationFrequency.DAILY,
          nbDaysAhead: 7,
          isActive: true,
          calendarIds: [calendar.id],
          fcmToken,
        })
        .expect(204)

      await request(app)
        .put("/notification-subscription")
        .send({
          frequency: NotificationFrequency.DAILY,
          nbDaysAhead: 7,
          isActive: true,
          calendarIds: [calendar.id],
          fcmToken: otherToken,
        })
        .expect(204)

      await request(app)
        .post("/notification-subscription/unsubscribe")
        .send({ fcmToken })
        .expect(204)

      const ds = app.get(DataSource)
      expect(
        await ds
          .getRepository(FcmNotificationChannel)
          .findOneBy({ token: fcmToken }),
      ).toBeNull()
      expect(await ds.getRepository(NotificationSubscription).count()).toBe(1)
      expect(
        await ds
          .getRepository(FcmNotificationChannel)
          .findOneBy({ token: otherToken }),
      ).not.toBeNull()
    })

    it("is idempotent for an unknown token", async () => {
      await request(app)
        .post("/notification-subscription/unsubscribe")
        .send({ fcmToken: `fcm_unknown_${nanoid()}` })
        .expect(204)
    })

    it("rejects missing or empty fcmToken", async () => {
      await request(app)
        .post("/notification-subscription/unsubscribe")
        .send({})
        .expect(400)
      await request(app)
        .post("/notification-subscription/unsubscribe")
        .send({ fcmToken: "" })
        .expect(400)
    })
  })
})
