const listeners = new Set<() => void>()
let requested = false

/** Requests mounting the lazy `<Toaster />` once a page needs to show toasts. */
export function ensureToasterMounted() {
  if (requested) return
  requested = true
  for (const listener of listeners) listener()
}

export function subscribeToasterMount(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export const isToasterRequested = () => requested
