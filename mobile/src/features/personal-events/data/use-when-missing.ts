import { useEffect, useEffectEvent, useRef } from "react"

/**
 * How long a date can be missing before its screen gives up on it. An edit from another
 * device can hide the date just before the event that takes its place is there.
 */
export const GONE_AFTER_MS = 500

/**
 * Tells how a wait ends: too late, or with the date back in time. The clock decides, also
 * when the date is back: a timer stops while the app sleeps. Another object starts to wait
 * again. Gives back whether the wait is over at this moment, also before it was told.
 */
export function useWhenMissing(
  missing: object | null,
  isBack: boolean,
  onEnd: (isTooLate: boolean) => void,
): () => boolean {
  const end = useEffectEvent(onEnd)
  const wait = useRef<{ missing: object; until: number }>(null)
  useEffect(() => {
    if (missing === null) return
    if (wait.current?.missing !== missing)
      wait.current = { missing, until: Date.now() + GONE_AFTER_MS }
    const left = wait.current.until - Date.now()
    if (isBack) return end(left <= 0)
    const timer = setTimeout(() => end(true), left)
    return () => clearTimeout(timer)
  }, [missing, isBack])
  return () =>
    missing !== null &&
    wait.current?.missing === missing &&
    wait.current.until <= Date.now()
}
