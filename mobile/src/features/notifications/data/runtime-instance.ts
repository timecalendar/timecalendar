import {
  disableFcmAndDeleteToken,
  disableFcmAutoInit,
  getFcmToken,
  recordUnknownError,
} from "@/firebase"

import {
  acknowledgeNotificationIntent,
  getNotificationIntentGeneration,
  isNotificationIntentDirty,
  markNotificationIntentDirty,
  resetNotificationIntent,
  subscribeNotificationIntent,
} from "./intent"
import {
  createNotificationSyncRuntime,
  type NotificationSyncRuntime,
} from "./notification-sync-runtime"
import {
  clearRegisteredFcmToken,
  getFrequency,
  getIsActive,
  getNbDaysAhead,
  getRegisteredFcmToken,
  isLegacyTokenCleanupDone,
  isPendingNativeTokenDelete,
  setLegacyTokenCleanupDone,
  setPendingNativeTokenDelete,
  setRegisteredFcmToken,
} from "./prefs"
import {
  putNotificationSubscription,
  unsubscribeNotificationSubscription,
} from "./transport"

export const notificationSyncRuntime: NotificationSyncRuntime =
  createNotificationSyncRuntime({
    getPreferences: () => ({
      frequency: getFrequency(),
      nbDaysAhead: getNbDaysAhead(),
      isActive: getIsActive(),
    }),
    getToken: getFcmToken,
    transport: putNotificationSubscription,
    unsubscribeTransport: unsubscribeNotificationSubscription,
    getRegisteredToken: getRegisteredFcmToken,
    setRegisteredToken: setRegisteredFcmToken,
    clearRegisteredToken: clearRegisteredFcmToken,
    disableAutoInit: disableFcmAutoInit,
    disableMessaging: disableFcmAndDeleteToken,
    isPendingNativeDelete: isPendingNativeTokenDelete,
    setPendingNativeDelete: setPendingNativeTokenDelete,
    isLegacyCleanupDone: isLegacyTokenCleanupDone,
    markLegacyCleanupDone: setLegacyTokenCleanupDone,
    recordError: recordUnknownError,
    isDirty: isNotificationIntentDirty,
    getGeneration: getNotificationIntentGeneration,
    markDirty: markNotificationIntentDirty,
    acknowledge: acknowledgeNotificationIntent,
    resetIntent: resetNotificationIntent,
    subscribeIntent: subscribeNotificationIntent,
  })

export function resetNotificationRuntimeState(): void {
  notificationSyncRuntime.resetForEnvironment()
}
