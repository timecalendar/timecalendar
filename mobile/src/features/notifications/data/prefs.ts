import {
  getBoolean,
  getNumber,
  getString,
  isStringArray,
  parseJsonArray,
  remove,
  setBoolean,
  setNumber,
  setString,
  STORAGE_KEYS,
  useStoredBoolean,
  useStoredNumber,
  useStoredString,
} from "@/storage"

import {
  markNotificationIntentDirty,
  publishNotificationIntent,
} from "./intent"
import {
  NOTIFICATION_KEYS,
  type NotificationFrequency,
  parseFrequency,
  parseIsActive,
  parseNbDaysAhead,
} from "./types"

// The local source of truth for the three notification preferences (design
// Decision 1 / ADR 027) — the PUT-only API has no read-back, so MMKV holds the
// state and the registration seam PUTs it idempotently. Mirrors settings/prefs:
// imperative get/set over the @/storage seam, each read validated through the
// total parsers, plus reactive read hooks so the prefs screen re-renders on a
// change. The Flutter importer can only write the old key.

export function getFrequency(): NotificationFrequency {
  return parseFrequency(getString(NOTIFICATION_KEYS.frequency))
}

export function setFrequency(frequency: NotificationFrequency): void {
  const intent = markNotificationIntentDirty()
  setString(NOTIFICATION_KEYS.frequency, frequency)
  publishNotificationIntent(intent)
}

export function getNbDaysAhead(): number {
  return parseNbDaysAhead(getNumber(NOTIFICATION_KEYS.nbDaysAhead))
}

export function setNbDaysAhead(nbDaysAhead: number): void {
  const intent = markNotificationIntentDirty()
  // Persist the clamped value so the store never holds an out-of-range number.
  setNumber(NOTIFICATION_KEYS.nbDaysAhead, parseNbDaysAhead(nbDaysAhead))
  publishNotificationIntent(intent)
}

export function getIsActive(): boolean {
  return parseIsActive(getBoolean(NOTIFICATION_KEYS.isActive))
}

export function setIsActive(isActive: boolean): void {
  const intent = markNotificationIntentDirty()
  setBoolean(NOTIFICATION_KEYS.isActive, isActive)
  publishNotificationIntent(intent)
  // Older v4 bundles read this key. Mirror an explicit change for rollback.
  setBoolean(STORAGE_KEYS.notificationIsActive, isActive)
}

// Reactive reads over the seam's useStored* (re-render consumers on a change),
// each validated through the total parsers — a read is infallible (Decision 6:
// the reactive prefs read never records).
export function useFrequency(): NotificationFrequency {
  return parseFrequency(useStoredString(NOTIFICATION_KEYS.frequency))
}

export function useNbDaysAhead(): number {
  return parseNbDaysAhead(useStoredNumber(NOTIFICATION_KEYS.nbDaysAhead))
}

export function useIsActive(): boolean {
  return parseIsActive(useStoredBoolean(NOTIFICATION_KEYS.isActive))
}

// The OS-permission "already asked" record (see ./permission). Not a
// preference: no intent is marked dirty and nothing is synchronized.
export function getPermissionRequested(): boolean {
  return getBoolean(NOTIFICATION_KEYS.permissionRequested) === true
}

export function setPermissionRequested(): void {
  setBoolean(NOTIFICATION_KEYS.permissionRequested, true)
}

export function getPermissionRequestedInstallId(): string | undefined {
  return getString(NOTIFICATION_KEYS.permissionRequestedInstallId)
}

export function setPermissionRequestedInstallId(installId: string): void {
  setString(NOTIFICATION_KEYS.permissionRequestedInstallId, installId)
}

export function getRegisteredFcmTokens(): string[] {
  const raw = getString(NOTIFICATION_KEYS.registeredToken)
  if (!raw || raw.length === 0) return []
  if (raw.startsWith("[")) {
    return Array.from(
      new Set(
        parseJsonArray<string>(raw, isStringArray).filter(
          (token) => token.length > 0,
        ),
      ),
    )
  }
  // Backwards-compatible read of legacy single-token string values.
  return [raw]
}

export function addRegisteredFcmToken(token: string): void {
  if (token.length === 0) return
  const existing = getRegisteredFcmTokens()
  if (existing.includes(token)) return
  setString(
    NOTIFICATION_KEYS.registeredToken,
    JSON.stringify([...existing, token]),
  )
}

export function removeRegisteredFcmToken(token: string): void {
  const existing = getRegisteredFcmTokens()
  const remaining = existing.filter((candidate) => candidate !== token)
  if (remaining.length === 0) {
    remove(NOTIFICATION_KEYS.registeredToken)
    return
  }
  setString(NOTIFICATION_KEYS.registeredToken, JSON.stringify(remaining))
}

export function clearRegisteredFcmTokens(): void {
  remove(NOTIFICATION_KEYS.registeredToken)
}

export function isPendingNativeTokenDelete(): boolean {
  return getBoolean(NOTIFICATION_KEYS.pendingNativeDelete) === true
}

export function setPendingNativeTokenDelete(pending: boolean): void {
  if (pending) {
    setBoolean(NOTIFICATION_KEYS.pendingNativeDelete, true)
  } else {
    remove(NOTIFICATION_KEYS.pendingNativeDelete)
  }
}

export function isLegacyTokenCleanupDone(): boolean {
  return getBoolean(NOTIFICATION_KEYS.legacyTokenCleanupDone) === true
}

export function setLegacyTokenCleanupDone(): void {
  setBoolean(NOTIFICATION_KEYS.legacyTokenCleanupDone, true)
}
