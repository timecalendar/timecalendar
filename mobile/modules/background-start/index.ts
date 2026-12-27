import { requireOptionalNativeModule } from "expo-modules-core"

/** One step of the background work. `at` is in milliseconds since 1970. */
export type BackgroundStep = { name: string; at: number }

/** What a message brought. iOS counts it to choose when to wake the app again. */
export type MessageResult = "newData" | "noData" | "failed"

// iOS only: Android already starts JavaScript for a message.
const native = requireOptionalNativeModule<{
  recordsSteps: boolean
  recordStep(name: string): void
  getSteps(): BackgroundStep[]
  startedByMessage(): boolean
  isInBackground(): Promise<boolean>
  getReceivedAt(messageId: string): number | null
  finishMessage(messageId: string, result: MessageResult): void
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

/** In milliseconds since 1970. Null when iOS no longer waits for this message. */
export function getReceivedAt(messageId: string): number | null {
  return native?.getReceivedAt(messageId) ?? null
}

/** iOS may stop the app once every message is finished. */
export function finishMessage(messageId: string, result: MessageResult): void {
  native?.finishMessage(messageId, result)
}
