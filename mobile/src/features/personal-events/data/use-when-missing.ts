import { useEffect, useEffectEvent } from "react"

/**
 * How long a date can be missing before its screen gives up on it. An edit from another
 * device can hide the date just before the event that takes its place is there.
 */
export const GONE_AFTER_MS = 500

/** Tells when this one is missing for too long. Another object starts to wait again. */
export function useWhenMissing(missing: object | null, onGone: () => void) {
  const gone = useEffectEvent(onGone)
  useEffect(() => {
    if (missing === null) return
    const timer = setTimeout(() => gone(), GONE_AFTER_MS)
    return () => clearTimeout(timer)
  }, [missing])
}
