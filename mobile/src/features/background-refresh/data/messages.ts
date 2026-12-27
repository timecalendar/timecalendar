import { setBackgroundMessageListener } from "@/firebase"

import { finishMessage, recordBackgroundStep } from "./native-bridge"

/** Call it once, before the first screen: a message can start the app without one. */
export function listenToBackgroundMessages(): void {
  recordBackgroundStep("JavaScript started")
  setBackgroundMessageListener(async ({ messageId }) => {
    recordBackgroundStep("handler called")
    if (messageId !== undefined) finishMessage(messageId)
  })
}
