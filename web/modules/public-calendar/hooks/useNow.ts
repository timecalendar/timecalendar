"use client"

import { useSyncExternalStore } from "react"

const TICK_MS = 15_000

function subscribe(onChange: () => void) {
  const interval = window.setInterval(onChange, TICK_MS)
  document.addEventListener("visibilitychange", onChange)
  return () => {
    window.clearInterval(interval)
    document.removeEventListener("visibilitychange", onChange)
  }
}

// Minute precision keeps the snapshot stable between ticks.
const getSnapshot = () => Math.floor(Date.now() / 60_000) * 60_000
const getServerSnapshot = (): number | null => null

/**
 * The current time in ms, floored to the minute and refreshed while the page
 * is open. `null` during server rendering and hydration, so nothing
 * time-dependent is rendered on the server.
 */
export function useNow(): number | null {
  return useSyncExternalStore<number | null>(
    subscribe,
    getSnapshot,
    getServerSnapshot,
  )
}
