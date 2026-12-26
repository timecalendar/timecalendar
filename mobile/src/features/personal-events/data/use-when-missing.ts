import { useEffect, useEffectEvent } from "react"

/**
 * How long a date can be missing before its screen gives up on it. An edit from another
 * device can hide the date just before the event that takes its place is there.
 */
export const GONE_AFTER_MS = 500

/** Tells when this date is missing for too long. */
export function useWhenMissing(date: string | null, onGone: () => void): void {
  const gone = useEffectEvent(onGone)
  useEffect(() => {
    if (date === null) return
    const timer = setTimeout(() => gone(), GONE_AFTER_MS)
    return () => clearTimeout(timer)
  }, [date])
}
