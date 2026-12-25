import { useSyncExternalStore } from "react"

let height = 0
const listeners = new Set<() => void>()

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** The toaster tells how high its front message is, in pixels. */
export const setMessageHeight = (next: number) => {
  if (next === height) return
  height = next
  for (const listener of listeners) listener()
}

/** The height of the message on the page, 0 without one. */
export const useMessageHeight = () =>
  useSyncExternalStore(
    subscribe,
    () => height,
    () => 0,
  )
