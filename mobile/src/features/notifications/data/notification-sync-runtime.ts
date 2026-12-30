import type {
  NotificationSubscriptionCreate,
  NotificationSubscriptionCreateLocale,
} from "@/api/generated/timeCalendar.schemas"

import type { NotificationIntentVersion } from "./intent"
import type { NotificationPermissionState } from "./permission"
import type {
  NotificationSubscriptionTransport,
  NotificationUnsubscribeTransport,
} from "./transport"
import type { NotificationFrequency } from "./types"

export type NotificationSyncWaitingReason = "registration" | "calendars"

export type NotificationSyncStatus =
  | Readonly<{ state: "pending" }>
  | Readonly<{ state: "waiting"; reason: NotificationSyncWaitingReason }>
  | Readonly<{ state: "error" }>
  | Readonly<{ state: "acknowledged" }>

export interface NotificationCalendarsSnapshot {
  calendars: readonly { id: string }[]
  ready: boolean
  revision: string
}

export interface NotificationSyncRuntimeDependencies {
  getPreferences: () => {
    frequency: NotificationFrequency
    nbDaysAhead: number
    isActive: boolean
  }
  getToken: () => Promise<string | null>
  transport: NotificationSubscriptionTransport
  unsubscribeTransport?: NotificationUnsubscribeTransport
  getRegisteredTokens?: () => string[]
  addRegisteredToken?: (token: string) => void
  removeRegisteredToken?: (token: string) => void
  clearRegisteredTokens?: () => void
  disableAutoInit?: () => Promise<void>
  disableMessaging?: () => Promise<void>
  isPendingNativeDelete?: () => boolean
  setPendingNativeDelete?: (pending: boolean) => void
  /** The registration of the data that was removed from this phone. */
  hasRegistrationToEnd?: () => boolean
  endRegistration?: (signal: AbortSignal) => Promise<void>
  isLegacyCleanupDone?: () => boolean
  markLegacyCleanupDone?: () => void
  recordError: (error: unknown, context: string) => void
  isDirty: () => boolean
  getGeneration: () => number
  markDirty: () => NotificationIntentVersion
  acknowledge: (generation: number) => boolean
  resetIntent: () => void
  subscribeIntent?: (
    listener: (version: NotificationIntentVersion) => void,
  ) => () => void
  setTimer?: (
    callback: () => void,
    delay: number,
  ) => ReturnType<typeof setTimeout>
  clearTimer?: (timer: ReturnType<typeof setTimeout>) => void
}

export interface NotificationSyncRuntime {
  getSnapshot: () => NotificationSyncStatus
  subscribe: (listener: () => void) => () => void
  start: () => void
  invalidate: () => void
  retry: () => void
  foreground: () => void
  setActive: (active: boolean) => void
  updatePermission: (permission: NotificationPermissionState) => void
  updateToken: (token: string | null) => void
  updateCalendars: (snapshot: NotificationCalendarsSnapshot) => void
  updateLocale: (locale: NotificationSubscriptionCreateLocale) => void
  updateTimezone: (timezone: string) => void
  dispose: () => void
  resetForEnvironment: () => void
}

const ACKNOWLEDGED = { state: "acknowledged" } as const
const PENDING = { state: "pending" } as const
const ERROR = { state: "error" } as const
const RETRY_DELAYS = [1_000, 5_000, 30_000] as const
const SANITIZED_SYNC_ERROR = "Notification subscription synchronization failed"

function calendarIdsKey(items: readonly { id: string }[]): string {
  return items
    .map((calendar) => calendar.id)
    .sort()
    .join("\n")
}

export function createNotificationSyncRuntime(
  dependencies: NotificationSyncRuntimeDependencies,
): NotificationSyncRuntime {
  const setTimer = dependencies.setTimer ?? setTimeout
  const clearTimer = dependencies.clearTimer ?? clearTimeout
  const listeners = new Set<() => void>()
  let status: NotificationSyncStatus = dependencies.isDirty()
    ? PENDING
    : ACKNOWLEDGED
  let live = false
  let active = true
  let epoch = 0
  let retryIndex = 0
  let timer: ReturnType<typeof setTimeout> | undefined
  let controller: AbortController | undefined
  let unsubscribeIntent: (() => void) | undefined
  let drainRequested = false
  let draining = false
  let permission: NotificationPermissionState = "unknown"
  let token: string | null | undefined
  let calendars: NotificationCalendarsSnapshot = {
    calendars: [],
    ready: false,
    revision: "pending",
  }
  let calendarsKey = ""
  let locale: NotificationSubscriptionCreateLocale = "fr"
  let timezone = "Europe/Paris"

  const publish = (next: NotificationSyncStatus): void => {
    status = next
    for (const listener of listeners) listener()
  }

  const cancelTimer = (): void => {
    if (timer === undefined) return
    clearTimer(timer)
    timer = undefined
  }

  const identitiesMatch = (
    generation: number,
    capturedEpoch: number,
  ): boolean =>
    live &&
    capturedEpoch === epoch &&
    generation === dependencies.getGeneration()

  const requestDrain = (): void => {
    drainRequested = true
    if (!live || !active || draining || timer !== undefined) return
    void drain()
  }

  const resumeDrain = (): void => {
    retryIndex = 0
    cancelTimer()
    requestDrain()
  }

  const scheduleRetry = (): void => {
    if (!live || !active || retryIndex >= RETRY_DELAYS.length) return
    const delay = RETRY_DELAYS[retryIndex]!
    retryIndex += 1
    timer = setTimer(() => {
      timer = undefined
      requestDrain()
    }, delay)
  }

  const handleFailure = (generation: number, capturedEpoch: number): void => {
    if (!identitiesMatch(generation, capturedEpoch)) {
      drainRequested = dependencies.isDirty()
      return
    }
    dependencies.recordError(
      new Error(SANITIZED_SYNC_ERROR),
      "notifications/subscription",
    )
    publish(ERROR)
    scheduleRetry()
  }

  const attemptRevocation = async (
    registeredTokens: readonly string[],
    needsNativeDelete: boolean,
    needsLegacyCleanup: boolean,
    generation: number,
    capturedEpoch: number,
  ): Promise<void> => {
    const isLegacyOnly =
      registeredTokens.length === 0 && !needsNativeDelete && needsLegacyCleanup
    const requestController = new AbortController()
    controller = requestController
    try {
      // Phase 1: remove every server subscription still in the durable token
      // journal (including rotated tokens whose prior cleanup didn't finish).
      // Persist pendingNativeDelete BEFORE removing each token so a crash or
      // offline deleteToken() failure never strands local cleanup.
      if (registeredTokens.length > 0) {
        // Wait for EVERY unsubscribe request to settle before returning or
        // throwing so a still-in-flight unsubscribe can never remove a token
        // newly registered by a later generation.
        const results = await Promise.allSettled(
          registeredTokens.map(async (registeredToken) => {
            await dependencies.unsubscribeTransport?.(
              registeredToken,
              requestController.signal,
              generation,
            )
            if (identitiesMatch(generation, capturedEpoch)) {
              dependencies.setPendingNativeDelete?.(true)
              dependencies.removeRegisteredToken?.(registeredToken)
            }
          }),
        )
        const firstFailure = results.find(
          (result): result is PromiseRejectedResult =>
            result.status === "rejected",
        )
        if (firstFailure !== undefined) {
          throw firstFailure.reason
        }
        token = undefined
        needsNativeDelete = true
      }

      if (!identitiesMatch(generation, capturedEpoch)) {
        drainRequested = dependencies.isDirty()
        return
      }

      // Phase 2: disable FCM auto-init and delete the native token on-device.
      // Failures propagate so backoff/online/foreground retry until done.
      if (needsNativeDelete || needsLegacyCleanup) {
        await dependencies.disableMessaging?.()
        dependencies.setPendingNativeDelete?.(false)
        dependencies.markLegacyCleanupDone?.()
        token = undefined
      }

      if (!identitiesMatch(generation, capturedEpoch)) {
        drainRequested = dependencies.isDirty()
        return
      }
      if (dependencies.acknowledge(generation)) {
        retryIndex = 0
        publish(ACKNOWLEDGED)
      }
    } catch {
      if (isLegacyOnly) {
        // One-shot legacy cleanup on an offline fresh/upgraded install with no
        // registered token retries silently without showing an error banner.
        if (!identitiesMatch(generation, capturedEpoch)) {
          drainRequested = dependencies.isDirty()
          return
        }
        publish(ACKNOWLEDGED)
        scheduleRetry()
        return
      }
      handleFailure(generation, capturedEpoch)
    } finally {
      if (controller === requestController) controller = undefined
    }
  }

  const attempt = async (): Promise<void> => {
    if (!dependencies.isDirty()) {
      publish(ACKNOWLEDGED)
      return
    }

    const generation = dependencies.getGeneration()
    const capturedEpoch = epoch
    if (dependencies.hasRegistrationToEnd?.()) {
      // First: a new registration would be made with the token that has to go.
      const requestController = new AbortController()
      controller = requestController
      try {
        await dependencies.endRegistration?.(requestController.signal)
        token = undefined
      } catch {
        handleFailure(generation, capturedEpoch)
        return
      } finally {
        if (controller === requestController) controller = undefined
      }
      if (!identitiesMatch(generation, capturedEpoch)) {
        drainRequested = dependencies.isDirty()
        return
      }
    }
    if (!active) return
    const preferences = dependencies.getPreferences()
    const shouldSubscribe = permission === "authorized" && preferences.isActive

    if (!shouldSubscribe) {
      // Immediately prevent new token minting even while offline.
      void dependencies.disableAutoInit?.().catch(() => {})

      const registeredTokens = dependencies.getRegisteredTokens?.() ?? []
      const needsNativeDelete = dependencies.isPendingNativeDelete?.() === true
      const needsLegacyCleanup =
        dependencies.isLegacyCleanupDone !== undefined &&
        !dependencies.isLegacyCleanupDone()

      if (
        registeredTokens.length === 0 &&
        !needsNativeDelete &&
        !needsLegacyCleanup
      ) {
        // Never mint or upload an FCM token when OS permission is not granted
        // or the user disabled push notifications before ever registering.
        token = undefined
        if (dependencies.acknowledge(generation)) {
          retryIndex = 0
          publish(ACKNOWLEDGED)
        }
        return
      }
      if (registeredTokens.length > 0 || needsNativeDelete) {
        publish(PENDING)
      }
      await attemptRevocation(
        registeredTokens,
        needsNativeDelete,
        needsLegacyCleanup,
        generation,
        capturedEpoch,
      )
      return
    }

    publish(PENDING)

    if (!calendars.ready) {
      publish({ state: "waiting", reason: "calendars" })
      return
    }

    let currentToken: string | null
    try {
      if (token === undefined) {
        // Mark native cleanup needed BEFORE starting native token acquisition
        // so revoking consent while getToken() is pending still runs
        // deleteToken() on the next drain even after legacy cleanup is done.
        dependencies.setPendingNativeDelete?.(true)
        currentToken = await dependencies.getToken()
      } else {
        currentToken = token
      }
    } catch {
      handleFailure(generation, capturedEpoch)
      return
    }

    if (!identitiesMatch(generation, capturedEpoch)) {
      drainRequested = dependencies.isDirty()
      return
    }
    // A grant can change while away in system settings. Resume only after
    // foreground has refreshed it, even if native token lookup just finished.
    if (!active) return
    // Re-verify live consent after awaiting native getToken() in case the user
    // revoked permission or toggled notifications off mid-lookup.
    const latestPreferences = dependencies.getPreferences()
    if (permission !== "authorized" || !latestPreferences.isActive) {
      drainRequested = true
      return
    }

    if (currentToken === null) {
      // Registration (APNs) is not ready yet. Nothing announces readiness, so
      // poll on the bounded backoff; after that, foreground, a token refresh or
      // the network returning resumes it.
      publish({ state: "waiting", reason: "registration" })
      scheduleRetry()
      return
    }

    // Write-ahead journal BEFORE calling transport (appending without losing
    // any previously registered token during rotation): if the user opts out or
    // revokes permission while this PUT is in flight (or the response is lost
    // after server commit), the next drain knows every candidate token to
    // unsubscribe.
    dependencies.addRegisteredToken?.(currentToken)

    const snapshot: NotificationSubscriptionCreate = {
      ...latestPreferences,
      fcmToken: currentToken,
      calendarIds: calendars.calendars.map((calendar) => calendar.id),
      locale,
      timezone,
      clientGeneration: generation,
    }

    const requestController = new AbortController()
    controller = requestController
    try {
      await dependencies.transport(snapshot, requestController.signal)
      dependencies.setPendingNativeDelete?.(false)
      dependencies.markLegacyCleanupDone?.()

      // Best-effort cleanup of any rotated tokens still in the journal; remove
      // each old token ONLY after the server acknowledges its deletion so a
      // failed cleanup or app exit never orphans a prior server subscription.
      const staleTokens = (dependencies.getRegisteredTokens?.() ?? []).filter(
        (candidate) => candidate !== currentToken,
      )
      for (const staleToken of staleTokens) {
        void dependencies
          .unsubscribeTransport?.(
            staleToken,
            new AbortController().signal,
            generation,
          )
          .then(() => {
            if (identitiesMatch(generation, capturedEpoch)) {
              dependencies.removeRegisteredToken?.(staleToken)
            }
          })
          .catch(() => {})
      }

      if (!identitiesMatch(generation, capturedEpoch)) {
        drainRequested = dependencies.isDirty()
        return
      }
      if (dependencies.acknowledge(generation)) {
        retryIndex = 0
        publish(ACKNOWLEDGED)
      }
    } catch {
      handleFailure(generation, capturedEpoch)
    } finally {
      if (controller === requestController) controller = undefined
    }
  }

  async function drain(): Promise<void> {
    draining = true
    try {
      while (live && active && drainRequested && timer === undefined) {
        drainRequested = false
        await attempt()
      }
    } finally {
      draining = false
    }
  }

  const acceptIntent = (version: NotificationIntentVersion): void => {
    if (version.rolledOver) {
      epoch += 1
      controller?.abort()
    }
    if (live) publish(PENDING)
    resumeDrain()
  }

  const markAndAccept = (): void => acceptIntent(dependencies.markDirty())

  const disposeWork = (): void => {
    live = false
    epoch += 1
    drainRequested = false
    cancelTimer()
    controller?.abort()
    controller = undefined
    unsubscribeIntent?.()
    unsubscribeIntent = undefined
    listeners.clear()
    status = ACKNOWLEDGED
  }

  return {
    getSnapshot: () => status,
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    start() {
      if (live) return
      live = true
      unsubscribeIntent = dependencies.subscribeIntent?.(acceptIntent)
      markAndAccept()
    },
    invalidate() {
      markAndAccept()
    },
    retry() {
      resumeDrain()
    },
    foreground() {
      active = true
      resumeDrain()
    },
    setActive(nextActive) {
      active = nextActive
      if (!active) cancelTimer()
    },
    updatePermission(nextPermission) {
      if (permission === nextPermission) return
      permission = nextPermission
      if (permission !== "authorized") {
        token = undefined
        void dependencies.disableAutoInit?.().catch(() => {})
      }
      if (live) markAndAccept()
    },
    updateToken(nextToken) {
      if (token === nextToken) return
      token = nextToken
      if (live && permission === "authorized") markAndAccept()
    },
    updateCalendars(nextCalendars) {
      const nextKey = calendarIdsKey(nextCalendars.calendars)
      if (calendars.ready === nextCalendars.ready && calendarsKey === nextKey) {
        return
      }
      calendarsKey = nextKey
      calendars = {
        calendars: [...nextCalendars.calendars],
        ready: nextCalendars.ready,
        revision: nextCalendars.revision,
      }
      if (live) markAndAccept()
    },
    updateLocale(nextLocale) {
      if (locale === nextLocale) return
      locale = nextLocale
      if (live) markAndAccept()
    },
    updateTimezone(nextTimezone) {
      if (timezone === nextTimezone) return
      timezone = nextTimezone
      if (live) markAndAccept()
    },
    dispose: disposeWork,
    resetForEnvironment() {
      disposeWork()
      permission = "unknown"
      token = undefined
      calendars = { calendars: [], ready: false, revision: "pending" }
      calendarsKey = ""
      dependencies.clearRegisteredTokens?.()
      dependencies.setPendingNativeDelete?.(false)
      dependencies.resetIntent()
    },
  }
}
