import { NestExpressApplication } from "@nestjs/platform-express"
import { calendarFactory } from "modules/calendar/factories/calendar.factory"
import { NotificationSubscriptionModule } from "modules/notification-subscription/notification-subscription.module"
import { NotificationFrequency } from "modules/notification-subscription/models/notification-frequency.enum"
import { NotificationSubscriptionService } from "modules/notification-subscription/services/notification-subscription.service"
import { NotificationSubscriptionRepository } from "modules/notification-subscription/repositories/notification-subscription.repository"
import { CalendarRepository } from "modules/calendar/repositories/calendar.repository"
import { nanoid } from "nanoid"
import createTestApp from "test-utils/create-test-app"

describe("NotificationSubscriptionService", () => {
  let app: NestExpressApplication
  let service: NotificationSubscriptionService
  let notificationSubscriptionRepository: NotificationSubscriptionRepository
  let calendarRepository: CalendarRepository

  beforeAll(async () => {
    app = await createTestApp({ imports: [NotificationSubscriptionModule] })
    service = app.get(NotificationSubscriptionService)
    notificationSubscriptionRepository = app.get(
      NotificationSubscriptionRepository,
    )
    calendarRepository = app.get(CalendarRepository)
  })

  describe("createOrUpdateSubscription", () => {
    it("creates subscription with valid calendars", async () => {
      const calendars = await calendarFactory().createList(2)
      const fcmToken = `fcm_${nanoid()}`

      const repositorySpy = jest.spyOn(
        notificationSubscriptionRepository,
        "createOrUpdateSubscription",
      )

      await service.createOrUpdateSubscription({
        frequency: NotificationFrequency.DAILY,
        nbDaysAhead: 14,
        isActive: true,
        locale: "fr",
        timezone: "Europe/Paris",
        calendarIds: calendars.map((c) => c.id),
        fcmToken,
      })

      expect(repositorySpy).toHaveBeenCalledWith(
        {
          frequency: NotificationFrequency.DAILY,
          nbDaysAhead: 14,
          isActive: true,
          locale: "fr",
          timezone: "Europe/Paris",
          refreshesInBackground: false,
        },
        expect.arrayContaining([
          expect.objectContaining({ id: calendars[0].id }),
          expect.objectContaining({ id: calendars[1].id }),
        ]),
        fcmToken,
        undefined,
      )
    })

    it("filters out non-existent calendar IDs", async () => {
      const existingCalendar = await calendarFactory().create()
      const nonExistentId = "00000000-0000-0000-0000-000000000000" // Valid UUID format
      const fcmToken = `fcm_${nanoid()}`

      const repositorySpy = jest.spyOn(
        notificationSubscriptionRepository,
        "createOrUpdateSubscription",
      )

      await service.createOrUpdateSubscription({
        frequency: NotificationFrequency.HOURLY,
        nbDaysAhead: 7,
        isActive: false,
        locale: "fr",
        timezone: "Europe/Paris",
        calendarIds: [existingCalendar.id, nonExistentId],
        fcmToken,
      })

      expect(repositorySpy).toHaveBeenCalledWith(
        {
          frequency: NotificationFrequency.HOURLY,
          nbDaysAhead: 7,
          isActive: false,
          locale: "fr",
          timezone: "Europe/Paris",
          refreshesInBackground: false,
        },
        [expect.objectContaining({ id: existingCalendar.id })], // Only existing calendar should be passed
        fcmToken,
        undefined,
      )
    })

    it("handles empty calendar IDs list", async () => {
      const fcmToken = `fcm_${nanoid()}`

      const repositorySpy = jest.spyOn(
        notificationSubscriptionRepository,
        "createOrUpdateSubscription",
      )

      await service.createOrUpdateSubscription({
        frequency: NotificationFrequency.IMMEDIATELY,
        nbDaysAhead: 3,
        isActive: true,
        locale: "fr",
        timezone: "Europe/Paris",
        calendarIds: [],
        fcmToken,
      })

      expect(repositorySpy).toHaveBeenCalledWith(
        {
          frequency: NotificationFrequency.IMMEDIATELY,
          nbDaysAhead: 3,
          isActive: true,
          locale: "fr",
          timezone: "Europe/Paris",
          refreshesInBackground: false,
        },
        [], // Empty array should be passed
        fcmToken,
        undefined,
      )
    })

    it("handles all non-existent calendar IDs", async () => {
      const nonExistentIds = [
        "00000000-0000-0000-0000-000000000001",
        "00000000-0000-0000-0000-000000000002",
        "00000000-0000-0000-0000-000000000003",
      ]
      const fcmToken = `fcm_${nanoid()}`

      const repositorySpy = jest.spyOn(
        notificationSubscriptionRepository,
        "createOrUpdateSubscription",
      )

      await service.createOrUpdateSubscription({
        frequency: NotificationFrequency.DAILY,
        nbDaysAhead: 10,
        isActive: true,
        locale: "fr",
        timezone: "Europe/Paris",
        calendarIds: nonExistentIds,
        fcmToken,
      })

      expect(repositorySpy).toHaveBeenCalledWith(
        {
          frequency: NotificationFrequency.DAILY,
          nbDaysAhead: 10,
          isActive: true,
          locale: "fr",
          timezone: "Europe/Paris",
          refreshesInBackground: false,
        },
        [], // Should result in empty array
        fcmToken,
        undefined,
      )
    })

    it("fetches calendars efficiently with findByIds", async () => {
      const calendars = await calendarFactory().createList(3)
      const fcmToken = `fcm_${nanoid()}`

      const calendarRepositorySpy = jest.spyOn(calendarRepository, "findByIds")

      await service.createOrUpdateSubscription({
        frequency: NotificationFrequency.HOURLY,
        nbDaysAhead: 5,
        isActive: true,
        locale: "fr",
        timezone: "Europe/Paris",
        calendarIds: calendars.map((c) => c.id),
        fcmToken,
      })

      // Verify findByIds was called once with all calendar IDs
      expect(calendarRepositorySpy).toHaveBeenCalledTimes(1)
      expect(calendarRepositorySpy).toHaveBeenCalledWith(
        calendars.map((c) => c.id),
      )
    })

    it("passes through all DTO properties correctly", async () => {
      const calendar = await calendarFactory().create()
      const fcmToken = `fcm_${nanoid()}`

      const repositorySpy = jest.spyOn(
        notificationSubscriptionRepository,
        "createOrUpdateSubscription",
      )

      await service.createOrUpdateSubscription({
        frequency: NotificationFrequency.DAILY,
        nbDaysAhead: 21,
        isActive: false,
        locale: "fr",
        timezone: "Europe/Paris",
        calendarIds: [calendar.id],
        fcmToken,
      })

      expect(repositorySpy).toHaveBeenCalledWith(
        {
          frequency: NotificationFrequency.DAILY,
          nbDaysAhead: 21,
          isActive: false,
          locale: "fr",
          timezone: "Europe/Paris",
          refreshesInBackground: false,
        },
        [expect.objectContaining({ id: calendar.id })],
        fcmToken,
        undefined,
      )
    })

    it("prevents a delayed PUT with an older clientGeneration from recreating a revoked subscription", async () => {
      const calendar = await calendarFactory().create()
      const fcmToken = `fcm_${nanoid()}`

      // Revocation lands first at generation 5
      await service.deleteSubscriptionByFcmToken(fcmToken, 5)

      // Delayed PUT from generation 4 arrives afterwards -> must be ignored
      await service.createOrUpdateSubscription({
        frequency: NotificationFrequency.IMMEDIATELY,
        nbDaysAhead: 7,
        isActive: true,
        locale: "fr",
        timezone: "Europe/Paris",
        calendarIds: [calendar.id],
        fcmToken,
        clientGeneration: 4,
      })

      // Same generation 5 PUT also ignored
      await service.createOrUpdateSubscription({
        frequency: NotificationFrequency.IMMEDIATELY,
        nbDaysAhead: 7,
        isActive: true,
        locale: "fr",
        timezone: "Europe/Paris",
        calendarIds: [calendar.id],
        fcmToken,
        clientGeneration: 5,
      })

      const deletedStale =
        await notificationSubscriptionRepository.deleteByFcmToken(fcmToken, 5)
      expect(deletedStale).toBe(false)

      // Newer re-subscribe at generation 6 succeeds
      await service.createOrUpdateSubscription({
        frequency: NotificationFrequency.IMMEDIATELY,
        nbDaysAhead: 7,
        isActive: true,
        locale: "fr",
        timezone: "Europe/Paris",
        calendarIds: [calendar.id],
        fcmToken,
        clientGeneration: 6,
      })

      // Delayed PUT (gen 4) and delayed unsubscribe (gen 5) after gen 6 PUT are both ignored
      await service.createOrUpdateSubscription({
        frequency: NotificationFrequency.DAILY,
        nbDaysAhead: 30,
        isActive: false,
        locale: "en",
        timezone: "UTC",
        calendarIds: [],
        fcmToken,
        clientGeneration: 4,
      })
      const delayedUnsubDeleted =
        await notificationSubscriptionRepository.deleteByFcmToken(fcmToken, 5)
      expect(delayedUnsubDeleted).toBe(false)

      // Active subscription at gen 6 is intact and deleted by gen 7 unsubscribe
      const deletedFresh =
        await notificationSubscriptionRepository.deleteByFcmToken(fcmToken, 7)
      expect(deletedFresh).toBe(true)
    })
  })
})
