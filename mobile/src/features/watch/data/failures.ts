import { recordBackgroundStep } from "@/features/background-refresh/data/native-bridge"
import { recordUnknownError } from "@/firebase"

const reported = new Set<string>()

/** Once per kind and per start of the app. `kind` holds nothing of the student. */
export function reportWatchFailure(kind: string): void {
  recordBackgroundStep(`failed: watch ${kind}`)
  if (reported.has(kind)) return
  reported.add(kind)
  recordUnknownError(new Error(`Failed: ${kind}`), "watch")
}

export const resetWatchFailuresForTests = (): void => reported.clear()
