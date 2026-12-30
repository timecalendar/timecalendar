const listeners = new Set<() => void>()
let requests = 0
let loaded = false

/** Requests mounting the lazy `<Toaster />` once a page needs to show toasts. */
export function ensureToasterMounted() {
  if (loaded) return
  requests += 1
  for (const listener of listeners) listener()
}

/** Marks the lazy `<Toaster />` as mounted so later toast calls do not re-notify. */
export function markToasterLoaded() {
  loaded = true
}

export function subscribeToasterMount(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export const isToasterRequested = () => requests > 0

export const getToasterRequestCount = () => requests

/** Resets module state between unit tests. */
export function resetToasterMountForTest() {
  requests = 0
  loaded = false
}
