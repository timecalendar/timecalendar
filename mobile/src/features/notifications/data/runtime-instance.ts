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
  addRegisteredFcmToken,
  clearRegisteredFcmTokens,
  getFrequency,
  getIsActive,
  getNbDaysAhead,
  getRegisteredFcmTokens,
  isLegacyTokenCleanupDone,
  isPendingNativeTokenDelete,
  removeRegisteredFcmToken,
  setLegacyTokenCleanupDone,
  setPendingNativeTokenDelete,
} from "./prefs"
import { endRegistration, hasRegistrationToEnd } from "./registration-to-end"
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
    getRegisteredTokens: getRegisteredFcmTokens,
    addRegisteredToken: addRegisteredFcmToken,
    removeRegisteredToken: removeRegisteredFcmToken,
    clearRegisteredTokens: clearRegisteredFcmTokens,
    disableAutoInit: disableFcmAutoInit,
    disableMessaging: disableFcmAndDeleteToken,
    isPendingNativeDelete: isPendingNativeTokenDelete,
    setPendingNativeDelete: setPendingNativeTokenDelete,
    hasRegistrationToEnd,
    endRegistration,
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
