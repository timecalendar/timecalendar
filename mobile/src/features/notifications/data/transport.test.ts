import type { NotificationSubscriptionCreate } from "@/api/generated/timeCalendar.schemas"
import { customFetch } from "@/api/mutator"
import { usePlatform } from "@/test-support/platform"

import {
  putNotificationSubscription,
  unsubscribeNotificationSubscription,
} from "./transport"

jest.mock("@/api/mutator", () => ({ customFetch: jest.fn() }))

const putBody = {
  frequency: "daily" as const,
  nbDaysAhead: 5,
  isActive: true,
  calendarIds: [],
  fcmToken: "current-token",
  locale: "fr",
  timezone: "Europe/Paris",
} satisfies NotificationSubscriptionCreate

it("uses the generated PUT contract and forwards caller cancellation", async () => {
  jest.mocked(customFetch).mockResolvedValueOnce(undefined)
  const controller = new AbortController()
  await putNotificationSubscription(putBody, controller.signal)

  expect(customFetch).toHaveBeenCalledWith("/notification-subscription", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...putBody, refreshesInBackground: true }),
    signal: controller.signal,
  })
})

describe("on Android", () => {
  usePlatform("android")

  it("says nothing of a refresh in the background", async () => {
    jest.mocked(customFetch).mockResolvedValueOnce(undefined)
    await putNotificationSubscription(putBody, new AbortController().signal)
    expect(jest.mocked(customFetch).mock.lastCall![1].body).toBe(
      JSON.stringify(putBody),
    )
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
