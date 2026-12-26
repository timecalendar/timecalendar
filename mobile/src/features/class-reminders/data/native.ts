import {
  addNotificationResponseReceivedListener,
  AndroidImportance,
  cancelScheduledNotificationAsync,
  dismissAllNotificationsAsync,
  getAllScheduledNotificationsAsync,
  getLastNotificationResponseAsync,
  type NotificationResponse,
  SchedulableTriggerInputTypes,
  scheduleNotificationAsync,
  setNotificationChannelAsync,
  setNotificationHandler,
} from "expo-notifications"
import { Platform } from "react-native"

import {
  CLASS_REMINDER_ID_PREFIX,
  type ClassReminderTarget,
  type PlannedClassReminder,
} from "./planner"

// The single import site for expo-notifications. It is used for LOCAL
// notifications only: remote push stays on @react-native-firebase/messaging
// (the @/firebase seam). Every call but clearNotificationTray is scoped to the
// `tc-class-reminder:` id namespace, so FCM notifications and anything else
// the OS holds are never read, cancelled or re-presented.

/** The Android channel the reminders post to (separate from FCM's). */
export const CLASS_REMINDER_CHANNEL_ID = "class_reminders"

/** Marks a notification payload as ours (the tap router's ownership test). */
const SOURCE = "tc-class-reminder"

export interface ClassReminderPayload {
  source: typeof SOURCE
  target: ClassReminderTarget
}

export function isClassReminderId(identifier: string): boolean {
  return identifier.startsWith(CLASS_REMINDER_ID_PREFIX)
}

/** Decode a tapped notification's data, or null when it is not ours. */
export function parseClassReminderPayload(
  identifier: string,
  data: unknown,
): ClassReminderTarget | null {
  if (!isClassReminderId(identifier)) return null
  if (data === null || typeof data !== "object") return null
  const record = data as Record<string, unknown>
  if (record.source !== SOURCE) return null
  const target = record.target as Record<string, unknown> | null | undefined
  if (target?.kind === "home") return { kind: "home" }
  if (
    target?.kind === "event" &&
    typeof target.uid === "string" &&
    target.uid.trim() !== ""
  )
    return {
      kind: "event",
      uid: target.uid,
      // Absent from a reminder that an earlier version planned: its event still opens.
      ...(typeof target.day === "string" && { day: target.day }),
    }
  return null
}

/** The ids of every pending TimeCalendar class reminder. */
export async function listScheduledClassReminderIds(): Promise<string[]> {
  const requests = await getAllScheduledNotificationsAsync()
  const ids: string[] = []
  for (const { identifier } of requests) {
    if (isClassReminderId(identifier)) ids.push(identifier)
  }
  return ids
}

export async function cancelClassReminder(identifier: string): Promise<void> {
  // Defense in depth: never cancel an id outside our namespace.
  if (!isClassReminderId(identifier)) return
  await cancelScheduledNotificationAsync(identifier)
}

export async function scheduleClassReminder(
  reminder: PlannedClassReminder,
): Promise<void> {
  const payload: ClassReminderPayload = {
    source: SOURCE,
    target: reminder.target,
  }
  await scheduleNotificationAsync({
    identifier: reminder.id,
    content: {
      title: reminder.title,
      body: reminder.body,
      data: { ...payload },
      sound: "default",
    },
    trigger: {
      type: SchedulableTriggerInputTypes.DATE,
      date: reminder.fireAt,
      channelId: CLASS_REMINDER_CHANNEL_ID,
    },
  })
}

/**
 * The ONE call outside our namespace: when the student removes the data of the
 * phone, alerts already shown name their classes too.
 */
export async function clearNotificationTray(): Promise<void> {
  await dismissAllNotificationsAsync()
}

/** Create (or re-localize) the Android channel. A no-op elsewhere. */
export async function ensureClassReminderChannel(copy: {
  name: string
  description: string
}): Promise<void> {
  if (Platform.OS !== "android") return
  await setNotificationChannelAsync(CLASS_REMINDER_CHANNEL_ID, {
    name: copy.name,
    description: copy.description,
    importance: AndroidImportance.DEFAULT,
  })
}

/**
 * Foreground presentation: a class reminder that comes due while the app is
 * open still shows as a banner; anything else (FCM schedule pushes) keeps its
 * previous foreground behavior — not presented, the app refetches instead.
 */
export function installClassReminderPresentation(): void {
  setNotificationHandler({
    handleNotification: (notification) => {
      const ours = isClassReminderId(notification.request.identifier)
      return Promise.resolve({
        shouldShowBanner: ours,
        shouldShowList: ours,
        shouldPlaySound: ours,
        shouldSetBadge: false,
      })
    },
  })
}

export function onClassReminderResponse(
  listener: (response: NotificationResponse) => void,
): () => void {
  const subscription = addNotificationResponseReceivedListener(listener)
  return () => subscription.remove()
}

export function getInitialClassReminderResponse(): Promise<NotificationResponse | null> {
  return getLastNotificationResponseAsync()
}

export type { NotificationResponse }
