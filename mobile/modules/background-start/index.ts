import { requireOptionalNativeModule } from "expo-modules-core"

/** One step of the background work. `at` is in milliseconds since 1970. */
export type BackgroundStep = { name: string; at: number }

// iOS only: Android already starts JavaScript for a message.
const native = requireOptionalNativeModule<{
  recordsSteps: boolean
  recordStep(name: string): void
  getSteps(): BackgroundStep[]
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
