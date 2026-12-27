import { createContext, use, useEffect, useEffectEvent } from "react"

export type FloatingTabBarContextValue = {
  /** How much of the page's bottom the bar covers, the system bar included. */
  cover: number
  /** Calls the listener with the key of the open tab when it is chosen again. */
  onReselect: (listener: (key: string) => void) => () => void
}

export const FloatingTabBarContext = createContext<FloatingTabBarContextValue>({
  cover: 0,
  onReselect: () => () => undefined,
})

/**
 * The bottom of the page that Android's floating tab bar covers, the system bar
 * included. A page under it runs to the bottom of the screen and gives its
 * scroll content this much room. 0 wherever the bar does not float.
 */
export function useFloatingTabBarCover(): number {
  return use(FloatingTabBarContext).cover
}

/** Runs when the open tab is chosen again on Android's floating tab bar. */
export function useTabReselect(key: string, onReselect: () => void): void {
  const subscribe = use(FloatingTabBarContext).onReselect
  const run = useEffectEvent((chosen: string) => {
    if (chosen === key) onReselect()
  })
  useEffect(() => subscribe((chosen) => run(chosen)), [subscribe])
}
