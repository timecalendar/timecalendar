import { useEffect, useRef } from "react"
import { AppState } from "react-native"

import { onOnlineRegained } from "@/api/query-managers"
import { useUserCalendarsSnapshot } from "@/features/calendar-sources/data"
import { useDisplayZone } from "@/features/settings/prefs"
import { onFcmTokenRefresh } from "@/firebase"
import i18n from "@/i18n"

import { getEffectiveLocale } from "./localization"
import {
  ensureNotificationPermission,
  refreshNotificationPermission,
  useNotificationPermissionStatus,
} from "./permission"
import {
  getRegisteredFcmTokens,
  isLegacyTokenCleanupDone,
  isPendingNativeTokenDelete,
  useIsActive,
} from "./prefs"
import { notificationSyncRuntime } from "./runtime-instance"

// The app-lifetime owner of the notification sync runtime (mounted once by the
// root layout). The OS permission is never cold-prompted at launch: the prompt
// waits until the user has a calendar to be notified about AND keeps
// notifications on, and the automatic prompt happens at most once (afterwards
// only an explicit settings action prompts).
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
  const isActive = useIsActive()
  const permission = useNotificationPermissionStatus()
  const mayPrompt = calendars.calendars.length > 0 && isActive
  const promptContextRef = useRef({ mayPrompt, permission })
  useEffect(() => {
    promptContextRef.current = { mayPrompt, permission }
  }, [mayPrompt, permission])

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
          const { mayPrompt: canPrompt } = promptContextRef.current
          if (canPrompt && freshPermission !== "authorized") {
            void ensureNotificationPermission(true).catch(() => {})
          }
        })
        .catch(() => {
          if (disposed || !isActiveAppState) return
          // Never resume a subscribe path under a potentially stale
          // `authorized` state, but allow pending revocation/cleanup to run and
          // retry the OS permission lookup once while still active.
          if (promptContextRef.current.permission !== "authorized") {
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

  // Only listen for FCM token refreshes while permission is authorized.
  useEffect(() => {
    if (permission !== "authorized") return
    return onFcmTokenRefresh((token) => {
      notificationSyncRuntime.updateToken(token)
    })
  }, [permission])

  useEffect(() => {
    void ensureNotificationPermission(mayPrompt).catch(() => {})
  }, [mayPrompt])

  useEffect(() => {
    notificationSyncRuntime.updatePermission(permission)
    if (permission === "unknown") return
    const hasPendingCleanup =
      getRegisteredFcmTokens().length > 0 ||
      isPendingNativeTokenDelete() ||
      !isLegacyTokenCleanupDone()
    if (permission === "authorized" || hasPendingCleanup) {
      notificationSyncRuntime.start()
    }
  }, [permission])
}
