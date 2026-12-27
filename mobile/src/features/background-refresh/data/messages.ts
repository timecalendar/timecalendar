import { setBackgroundMessageListener } from "@/firebase"

import { reportFailure } from "./failures"
import {
  finishDelivery,
  getDelivery,
  type MessageResult,
  recordBackgroundStep,
} from "./native-bridge"
import type * as Refresh from "./refresh"

/** From the moment iOS gave the message, as the next one. */
const SAVE_LIMIT_MS = 20_000
/** The native part ends the message then: the same limit as in BackgroundMessages.swift. */
const MESSAGE_LIMIT_MS = 23_000
/** Less than this is not enough for a refresh. */
const REFRESH_MIN_MS = 5_000

/** An alert about a class, an alert about several, and the daily message without one. */
const REFRESH_ACTIONS = [
  "calendar_changed",
  "calendar_digest",
  "calendar_refresh",
]

async function refreshAfterMessage(receivedAt: number): Promise<MessageResult> {
  const saveUntil = receivedAt + SAVE_LIMIT_MS
  if (saveUntil - Date.now() < REFRESH_MIN_MS) {
    reportFailure("JavaScript came too late")
    return "failed"
  }
  // Here, and not at the top: these modules open the database.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { refreshInBackground } = require("./refresh") as typeof Refresh
  return refreshInBackground({
    saveUntil,
    end: receivedAt + MESSAGE_LIMIT_MS,
  })
}

/** Call it once, before the first screen: a message can start the app without one. */
export function listenToBackgroundMessages(): void {
  recordBackgroundStep("JavaScript started")
  setBackgroundMessageListener(async ({ messageId, data }) => {
    let result: MessageResult = "noData"
    let delivery: ReturnType<typeof getDelivery> = null
    // Nothing may escape: before the first screen, expo-updates takes an error for an
    // update that does not work.
    try {
      recordBackgroundStep("handler called")
      if (messageId === undefined) return
      // Null on Android, and for a message that iOS no longer waits for.
      delivery = getDelivery(messageId)
      if (delivery && REFRESH_ACTIONS.includes(String(data?.action)))
        result = await refreshAfterMessage(delivery.receivedAt)
    } catch {
      result = "failed"
      reportFailure("start")
    } finally {
      if (delivery) finishDelivery(delivery.number, result)
    }
  })
}
