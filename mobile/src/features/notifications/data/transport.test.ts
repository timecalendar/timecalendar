import type { NotificationSubscriptionCreate } from "@/api/generated/timeCalendar.schemas"
import { customFetch } from "@/api/mutator"

import {
  putNotificationSubscription,
  unsubscribeNotificationSubscription,
} from "./transport"

jest.mock("@/api/mutator", () => ({ customFetch: jest.fn() }))

it("uses the generated PUT contract and forwards caller cancellation", async () => {
  jest.mocked(customFetch).mockResolvedValueOnce(undefined)
  const controller = new AbortController()
  const body = {
    frequency: "daily" as const,
    nbDaysAhead: 5,
    isActive: true,
    calendarIds: [],
    fcmToken: "current-token",
    locale: "fr",
    timezone: "Europe/Paris",
  } satisfies NotificationSubscriptionCreate

  await putNotificationSubscription(body, controller.signal)

  expect(customFetch).toHaveBeenCalledWith("/notification-subscription", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: controller.signal,
  })
})

it("uses the generated POST unsubscribe contract and forwards caller cancellation", async () => {
  jest.mocked(customFetch).mockResolvedValueOnce(undefined)
  const controller = new AbortController()

  await unsubscribeNotificationSubscription("old-token", controller.signal)

  expect(customFetch).toHaveBeenCalledWith(
    "/notification-subscription/unsubscribe",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ fcmToken: "old-token" }),
      signal: controller.signal,
    },
  )
})
