import { useSyncExternalStore } from "react"
import { AppState } from "react-native"

function isActiveState(state: string | null | undefined): boolean {
  return state !== "background" && state !== "inactive"
}

// Single ref-counted AppState subscription shared by animations and timers
// that pause whenever the app leaves the active foreground state.
let active = isActiveState(AppState.currentState)
let subscription: { remove(): void } | undefined
const listeners = new Set<() => void>()

function publish(next: boolean): void {
  if (active === next) return
  active = next
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void): () => void {
  const first = listeners.size === 0
  listeners.add(listener)
  if (first) {
    active = isActiveState(AppState.currentState)
    subscription = AppState.addEventListener("change", (state) => {
      publish(isActiveState(state))
    })
  }
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0) {
      subscription?.remove()
      subscription = undefined
    }
  }
}

const getSnapshot = (): boolean =>
  listeners.size === 0 ? isActiveState(AppState.currentState) : active

export function useAppActive(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
}
