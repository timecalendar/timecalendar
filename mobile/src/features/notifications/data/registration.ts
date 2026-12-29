import { useEffect, useRef } from "react"
import { AppState } from "react-native"

import { onOnlineRegained } from "@/api/query-managers"
import { useUserCalendarsSnapshot } from "@/features/calendar-sources/data"
import { useDisplayZone } from "@/features/settings/prefs"
import { onFcmTokenRefresh } from "@/firebase"
import i18n from "@/i18n"

import { getEffectiveLocale } from "./localization"
import {
  refreshNotificationPermission,
  useNotificationPermissionStatus,
} from "./permission"
import {
  getRegisteredFcmTokens,
  isLegacyTokenCleanupDone,
  isPendingNativeTokenDelete,
  useIsActive,
} from "./prefs"
import { hasRegistrationToEnd } from "./registration-to-end"
import { notificationSyncRuntime } from "./runtime-instance"

// The app-lifetime owner of the notification sync runtime (mounted once by the
// root layout). Never prompts the OS for notification permission automatically:
// the OS dialog is shown only from an explicit user action (the post-import
// opt-in card or Settings › Notifications / Class reminders).
//
// Consent guarantee (P0-1): when notification permission is not granted, the
// runtime never mints or uploads an FCM token. It starts only when permission
// is authorized — or when permission is settled (including Android 13+ cold
// start as `not_determined` after OS revocation) and cleanup work exists
// (previously registered token, pending native delete, or one-shot legacy
// auto-init cleanup).
export function useNotificationSyncRuntime(): void {
  const calendars = useUserCalendarsSnapshot()
  const timezone = useDisplayZone()
  const subscribed = useIsActive()
  const permission = useNotificationPermissionStatus()
  const permissionRef = useRef(permission)
  useEffect(() => {
    permissionRef.current = permission
  }, [permission])

  useEffect(() => {
    // A failed user_calendars read surfaces as a "ready" empty list; forwarding
    // it would POST `calendarIds: []` and unsubscribe the device from every
    // push. Keep the last valid state until a clean read lands.
    if (calendars.error !== undefined) return
    notificationSyncRuntime.updateCalendars(calendars)
  }, [calendars])

  useEffect(() => {
    notificationSyncRuntime.updateTimezone(timezone)
  }, [timezone])

  useEffect(() => {
    notificationSyncRuntime.updateLocale(getEffectiveLocale())
    notificationSyncRuntime.setActive(AppState.currentState === "active")

    const onLanguageChanged = () => {
      notificationSyncRuntime.updateLocale(getEffectiveLocale())
    }
    i18n.on("languageChanged", onLanguageChanged)
    let disposed = false
    let isActiveAppState = AppState.currentState === "active"
    let foregroundRetryTimer: ReturnType<typeof setTimeout> | undefined
    const clearForegroundRetry = () => {
      if (foregroundRetryTimer === undefined) return
      clearTimeout(foregroundRetryTimer)
      foregroundRetryTimer = undefined
    }
    const refreshAndResumeForeground = (allowRetry: boolean) => {
      // Refresh OS permission BEFORE resuming foreground drain so a user
      // returning from system settings after revoking notifications never
      // triggers a getToken()/PUT under the stale `authorized` state.
      void refreshNotificationPermission()
        .then((freshPermission) => {
          if (disposed || !isActiveAppState) return
          clearForegroundRetry()
          notificationSyncRuntime.updatePermission(freshPermission)
          notificationSyncRuntime.foreground()
        })
        .catch(() => {
          if (disposed || !isActiveAppState) return
          // Never resume a subscribe path under a potentially stale
          // `authorized` state, but allow pending revocation/cleanup to run and
          // retry the OS permission lookup once while still active.
          if (permissionRef.current !== "authorized") {
            notificationSyncRuntime.foreground()
            return
          }
          if (allowRetry) {
            clearForegroundRetry()
            foregroundRetryTimer = setTimeout(() => {
              foregroundRetryTimer = undefined
              refreshAndResumeForeground(false)
            }, 1_000)
          }
        })
    }
    const appStateSubscription = AppState.addEventListener(
      "change",
      (state) => {
        if (state === "active") {
          isActiveAppState = true
          refreshAndResumeForeground(true)
        } else {
          isActiveAppState = false
          clearForegroundRetry()
          notificationSyncRuntime.setActive(false)
        }
      },
    )

    // A sync that failed or waited offline resumes as soon as the network is
    // back, instead of at the next foreground.
    const unsubscribeOnline = onOnlineRegained(() => {
      notificationSyncRuntime.retry()
    })

    return () => {
      disposed = true
      clearForegroundRetry()
      unsubscribeOnline()
      i18n.off("languageChanged", onLanguageChanged)
      appStateSubscription.remove()
      notificationSyncRuntime.dispose()
    }
  }, [])

  // A grant for local reminders alone never starts a push listener.
  useEffect(() => {
    if (!subscribed || permission !== "authorized") return
    return onFcmTokenRefresh((token) => {
      notificationSyncRuntime.updateToken(token)
    })
  }, [permission, subscribed])

  useEffect(() => {
    notificationSyncRuntime.updatePermission(
      permission === "blocked_or_dismissed" ? "not_determined" : permission,
    )
    if (permission === "unknown") return
    const hasPendingCleanup =
      hasRegistrationToEnd() ||
      getRegisteredFcmTokens().length > 0 ||
      isPendingNativeTokenDelete() ||
      !isLegacyTokenCleanupDone()
    if (permission === "authorized" || hasPendingCleanup) {
      notificationSyncRuntime.start()
    }
  }, [permission])
}
