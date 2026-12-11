import { useSyncExternalStore } from "react"
import { AccessibilityInfo } from "react-native"

// Single ref-counted subscription shared across all callers so animated
// components share one native listener and one initial bridge read.
let reduceMotionValue: boolean | null = null
let generation = 0
let subscription: { remove(): void } | undefined
const listeners = new Set<() => void>()

function publish(next: boolean | null): void {
  if (reduceMotionValue === next) return
  reduceMotionValue = next
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void): () => void {
  const first = listeners.size === 0
  listeners.add(listener)
  if (first) {
    const current = ++generation
    let changed = false
    const applyInitial = (enabled: boolean) => {
      if (current === generation && !changed) publish(enabled)
    }
    void AccessibilityInfo.isReduceMotionEnabled().then(applyInitial, () =>
      applyInitial(true),
    )
    subscription = AccessibilityInfo.addEventListener(
      "reduceMotionChanged",
      (enabled) => {
        changed = true
        if (current === generation) publish(enabled)
      },
    )
  }
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0) {
      generation += 1
      subscription?.remove()
      subscription = undefined
      reduceMotionValue = null
    }
  }
}

const getSnapshot = (): boolean | null => reduceMotionValue

export function useReducedMotion(): boolean | null {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
}
