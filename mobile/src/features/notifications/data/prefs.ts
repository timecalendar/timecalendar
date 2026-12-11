import {
  getBoolean,
  getNumber,
  getString,
  remove,
  setBoolean,
  setNumber,
  setString,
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
// change. This is the ONLY place the notifications feature touches @/storage (B-1).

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

export function getRegisteredFcmToken(): string | undefined {
  const token = getString(NOTIFICATION_KEYS.registeredToken)
  return token && token.length > 0 ? token : undefined
}

export function setRegisteredFcmToken(token: string): void {
  setString(NOTIFICATION_KEYS.registeredToken, token)
}

export function clearRegisteredFcmToken(): void {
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
