import type { BackgroundStep } from "@/features/background-refresh"

import { addWatchStepsListener, getWatchSteps } from "./native-bridge"

// The steps that the watch recorded, in test builds only. It sends them with its next answer,
// so the last ones can come later: the face is prepared after the answer to its document.

/** The largest time that a `Date` can hold. */
const MAX_AT = 8.64e15

function readStep(step: unknown): BackgroundStep[] {
  if (typeof step !== "object" || step === null) return []
  const { name, at, revision } = step as Record<string, unknown>
  if (typeof name !== "string" || typeof at !== "number") return []
  if (Math.abs(at) > MAX_AT) return []
  const end = typeof revision === "number" ? ` ${revision}` : ""
  return [{ name: `watch: ${name}${end}`, at }]
}

/** The list is described in watch/contract/README.md. */
function readSteps(text: string | null): BackgroundStep[] {
  if (text === null) return []
  try {
    const steps: unknown = JSON.parse(text)
    return Array.isArray(steps) ? steps.flatMap(readStep) : []
  } catch {
    return []
  }
}

/** What the watch sent last, in the words of the steps of the phone. */
export const readWatchSteps = async (): Promise<BackgroundStep[]> =>
  readSteps(await getWatchSteps())

/** Hears each new list, which replaces the one before. Returns how to stop. */
export function followWatchSteps(
  listener: (steps: BackgroundStep[]) => void,
): () => void {
  const subscription = addWatchStepsListener((text) =>
    listener(readSteps(text)),
  )
  return () => subscription.remove()
}
