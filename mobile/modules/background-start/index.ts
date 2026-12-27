import { requireOptionalNativeModule } from "expo-modules-core"

/** One step of the background work. `at` is in milliseconds since 1970. */
export type BackgroundStep = { name: string; at: number }

/**
 * One arrival of a message: iOS can give the same message twice, and waits for the end of
 * each. `receivedAt` is in milliseconds since 1970.
 */
export type Delivery = { number: number; receivedAt: number }

/** What a message brought. iOS counts it to choose when to wake the app again. */
export type MessageResult = "newData" | "noData" | "failed"

// iOS only: Android already starts JavaScript for a message.
const native = requireOptionalNativeModule<{
  recordsSteps: boolean
  recordStep(name: string): void
  getSteps(): BackgroundStep[]
  startedByMessage(): boolean
  isInBackground(): Promise<boolean>
  getDelivery(messageId: string): Delivery | null
  finishDelivery(number: number, result: MessageResult): void
}>("BackgroundStart")

/** True in test builds only. */
export function recordsBackgroundSteps(): boolean {
  return native?.recordsSteps ?? false
}

export function recordBackgroundStep(name: string): void {
  native?.recordStep(name)
}

export function getBackgroundSteps(): BackgroundStep[] {
  return native?.getSteps() ?? []
}

/**
 * True when a message arrived in the background and the app was never active since it
 * started. Always false on Android.
 */
export function startedByMessage(): boolean {
  return native?.startedByMessage() ?? false
}

export async function isInBackground(): Promise<boolean> {
  return (await native?.isInBackground()) ?? false
}

/** The last one of this message. Null when iOS no longer waits for it. */
export function getDelivery(messageId: string): Delivery | null {
  return native?.getDelivery(messageId) ?? null
}

/** iOS may stop the app once every message is finished. */
export function finishDelivery(number: number, result: MessageResult): void {
  native?.finishDelivery(number, result)
}
