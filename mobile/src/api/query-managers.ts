import { focusManager, onlineManager } from "@tanstack/react-query"
import { addNetworkStateListener, getNetworkStateAsync } from "expo-network"
import { useSyncExternalStore } from "react"
import { AppState } from "react-native"

// TanStack Query's managers default to browser events (`online`, the
// `visibilitychange` focus signal) that React Native never fires. Without them
// a query neither pauses offline nor refetches when the app returns to the
// foreground. This binds them to the native signals: expo-network reachability
// and AppState. Installed once at module scope by the root layout.

export type NetworkStateLike = {
  isConnected?: boolean | null
  isInternetReachable?: boolean | null
}

type Subscription = { remove(): void }

export type QueryManagerDeps = {
  addNetworkListener: (
    listener: (state: NetworkStateLike) => void,
  ) => Subscription
  getNetworkState: () => Promise<NetworkStateLike>
  addAppStateListener: (listener: (state: string) => void) => Subscription
}

/**
 * Online unless the OS says otherwise: `null` reachability means "not yet
 * known", and pausing every query on an unknown would stall cold starts.
 */
export const isOnline = (state: NetworkStateLike) =>
  state.isConnected !== false && state.isInternetReachable !== false

export function installQueryManagers(deps: QueryManagerDeps): void {
  onlineManager.setEventListener((setOnline) => {
    void deps
      .getNetworkState()
      .then((state) => setOnline(isOnline(state)))
      .catch(() => undefined)
    const subscription = deps.addNetworkListener((state) =>
      setOnline(isOnline(state)),
    )
    return () => subscription.remove()
  })
  focusManager.setEventListener((handleFocus) => {
    const subscription = deps.addAppStateListener((state) =>
      handleFocus(state === "active"),
    )
    return () => subscription.remove()
  })
}

let started = false

/** Binds the managers to expo-network and AppState; idempotent. */
export function startQueryManagers(): void {
  if (started) return
  started = true
  installQueryManagers({
    addNetworkListener: addNetworkStateListener,
    getNetworkState: getNetworkStateAsync,
    addAppStateListener: (listener) =>
      AppState.addEventListener("change", listener),
  })
}

const subscribeOnline = (listener: () => void) =>
  onlineManager.subscribe(listener)
const readOnline = () => onlineManager.isOnline()

/** The reachability TanStack Query pauses on, for UI that explains it. */
export function useIsOnline(): boolean {
  return useSyncExternalStore(subscribeOnline, readOnline, readOnline)
}

/**
 * Calls `listener` each time reachability goes from offline back to online,
 * for work that waits on the network outside TanStack Query. Returns the
 * unsubscribe.
 */
export function onOnlineRegained(listener: () => void): () => void {
  let online = onlineManager.isOnline()
  return onlineManager.subscribe((next) => {
    const regained = next && !online
    online = next
    if (regained) listener()
  })
}
