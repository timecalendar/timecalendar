import { disableFcmAndDeleteToken, disableFcmAutoInit } from "@/firebase"
import {
  getString,
  isStringArray,
  remove,
  setString,
  STORAGE_KEYS,
} from "@/storage"

import { getNotificationIntentGeneration } from "./intent"
import {
  getRegisteredFcmTokens,
  isPendingNativeTokenDelete,
  setPendingNativeTokenDelete,
} from "./prefs"
import { unsubscribeNotificationSubscription } from "./transport"

// The student removed the data of this phone: its registration for alerts ends too,
// on the server and at Firebase. Both need the network, so what is left to do stays
// here, alone, and the sync runtime does it before any new registration.

interface RegistrationToEnd {
  tokens: string[]
  /** The server ignores an unsubscribe older than the registration. */
  generation: number
}

function read(): RegistrationToEnd | null {
  const raw = getString(STORAGE_KEYS.notificationRegistrationToEnd)
  if (raw === undefined) return null
  try {
    const { tokens, generation } = JSON.parse(raw) as Partial<RegistrationToEnd>
    return {
      tokens: isStringArray(tokens) ? tokens : [],
      generation: Number.isSafeInteger(generation) ? generation! : 0,
    }
  } catch {
    // The native token still has to go.
    return { tokens: [], generation: 0 }
  }
}

const save = (value: RegistrationToEnd): void =>
  setString(STORAGE_KEYS.notificationRegistrationToEnd, JSON.stringify(value))

export const hasRegistrationToEnd = (): boolean => read() !== null

/** Before the preferences are erased: they hold the token. Works offline. */
export function rememberRegistrationToEnd(): void {
  const before = read()
  const tokens = getRegisteredFcmTokens()
  if (!before && tokens.length === 0 && !isPendingNativeTokenDelete()) return
  save({
    tokens: [...new Set([...(before?.tokens ?? []), ...tokens])],
    generation: Math.max(
      before?.generation ?? 0,
      getNotificationIntentGeneration(),
    ),
  })
  void disableFcmAutoInit().catch(() => undefined)
}

/** Rejects when something is left to do. */
export async function endRegistration(signal: AbortSignal): Promise<void> {
  const toEnd = read()
  if (!toEnd) return
  const { generation } = toEnd
  // All of them, even when one fails: each token that ended is not asked again.
  const endings = await Promise.allSettled(
    toEnd.tokens.map(async (token) => {
      await unsubscribeNotificationSubscription(token, signal, generation)
      toEnd.tokens = toEnd.tokens.filter((other) => other !== token)
      save(toEnd)
    }),
  )
  const failure = endings.find(({ status }) => status === "rejected")
  if (failure?.status === "rejected") throw failure.reason
  await disableFcmAndDeleteToken()
  setPendingNativeTokenDelete(false)
  remove(STORAGE_KEYS.notificationRegistrationToEnd)
}
