import { setBackgroundMessageListener } from "@/firebase"

import { reportFailure } from "./failures"
import {
  finishMessage,
  getReceivedAt,
  recordBackgroundStep,
} from "./native-bridge"
import type * as Refresh from "./refresh"

/** From the moment iOS gave the message. iOS ends an app that takes 30 seconds. */
const REFRESH_LIMIT_MS = 20_000
/** Less than this is not enough for a refresh. */
const REFRESH_MIN_MS = 5_000

/** An alert about a class, an alert about several, and the daily message without one. */
const REFRESH_ACTIONS = [
  "calendar_changed",
  "calendar_digest",
  "calendar_refresh",
]

async function refreshAfterMessage(receivedAt: number): Promise<void> {
  const until = receivedAt + REFRESH_LIMIT_MS
  if (until - Date.now() < REFRESH_MIN_MS) {
    reportFailure("JavaScript came too late")
    return
  }
  // Here, and not at the top: these modules open the database.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { refreshInBackground } = require("./refresh") as typeof Refresh
  await refreshInBackground(until)
}

/** Call it once, before the first screen: a message can start the app without one. */
export function listenToBackgroundMessages(): void {
  recordBackgroundStep("JavaScript started")
  setBackgroundMessageListener(async ({ messageId, data }) => {
    // Nothing may escape: before the first screen, expo-updates takes an error for an
    // update that does not work.
    try {
      recordBackgroundStep("handler called")
      if (messageId === undefined) return
      // Null on Android, and for a message that iOS no longer waits for.
      const receivedAt = getReceivedAt(messageId)
      if (receivedAt !== null && REFRESH_ACTIONS.includes(String(data?.action)))
        await refreshAfterMessage(receivedAt)
    } catch {
      reportFailure("start")
    } finally {
      if (messageId !== undefined) finishMessage(messageId)
    }
  })
}
