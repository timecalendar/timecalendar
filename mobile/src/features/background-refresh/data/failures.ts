import { recordUnknownError } from "@/firebase"

import { recordBackgroundStep } from "./native-bridge"

const reported = new Set<string>()

/** Once per kind and per start of the app. `kind` holds nothing of the student. */
export function reportFailure(kind: string): void {
  recordBackgroundStep(`failed: ${kind}`)
  if (reported.has(kind)) return
  reported.add(kind)
  recordUnknownError(new Error(`Failed: ${kind}`), "background-refresh")
}
