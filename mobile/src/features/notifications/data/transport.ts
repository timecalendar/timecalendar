import {
  notificationSubscriptionControllerCreateOrUpdateSubscription,
  notificationSubscriptionControllerUnsubscribe,
} from "@/api/generated/notification-subscription/notification-subscription"
import type { NotificationSubscriptionCreate } from "@/api/generated/timeCalendar.schemas"

export type NotificationSubscriptionTransport = (
  snapshot: NotificationSubscriptionCreate,
  signal: AbortSignal,
) => Promise<void>

export type NotificationUnsubscribeTransport = (
  fcmToken: string,
  signal: AbortSignal,
) => Promise<void>

export const putNotificationSubscription: NotificationSubscriptionTransport = (
  snapshot,
  signal,
) =>
  notificationSubscriptionControllerCreateOrUpdateSubscription(snapshot, {
    signal,
  })

export const unsubscribeNotificationSubscription: NotificationUnsubscribeTransport =
  (fcmToken, signal) =>
    notificationSubscriptionControllerUnsubscribe({ fcmToken }, { signal })
