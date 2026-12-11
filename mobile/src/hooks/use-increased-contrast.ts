import { useSyncExternalStore } from "react"
import { AccessibilityInfo, Platform } from "react-native"

// Single ref-counted subscription shared by every event row and screen on
// Android: avoids registering N native AccessibilityInfo listeners and firing
// N async bridge queries as AgendaList / Home rows mount and recycle.
let androidValue = false
let androidGeneration = 0
let androidSubscription: { remove(): void } | undefined
const androidListeners = new Set<() => void>()

function publishAndroid(next: boolean): void {
  if (androidValue === next) return
  androidValue = next
  for (const listener of androidListeners) listener()
}

function subscribeAndroid(listener: () => void): () => void {
  const first = androidListeners.size === 0
  androidListeners.add(listener)
  if (first) {
    const generation = ++androidGeneration
    let changed = false
    void AccessibilityInfo.isHighTextContrastEnabled()
      .then((value) => {
        if (generation === androidGeneration && !changed) {
          publishAndroid(value)
        }
      })
      .catch(() => {
        if (generation === androidGeneration && !changed) {
          publishAndroid(false)
        }
      })
    androidSubscription = AccessibilityInfo.addEventListener(
      "highTextContrastChanged",
      (value) => {
        changed = true
        if (generation === androidGeneration) publishAndroid(value)
      },
    )
  }
  return () => {
    androidListeners.delete(listener)
    if (androidListeners.size === 0) {
      androidGeneration += 1
      androidSubscription?.remove()
      androidSubscription = undefined
      androidValue = false
    }
  }
}

const subscribeNoop = () => () => {}
const getAndroidSnapshot = () => androidValue
const getFalseSnapshot = () => false

/** Android's high-text-contrast setting; iOS has no supported signal. */
export function useIncreasedContrast(platform: string = Platform.OS): boolean {
  const isAndroid = platform === "android"
  return useSyncExternalStore(
    isAndroid ? subscribeAndroid : subscribeNoop,
    isAndroid ? getAndroidSnapshot : getFalseSnapshot,
    getFalseSnapshot,
  )
}
