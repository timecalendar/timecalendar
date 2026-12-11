import { useRef, type TouchEvent } from "react"

const SWIPE_DISTANCE = 56

/** Touch handlers calling `onSwipe(1)` on a left swipe, `onSwipe(-1)` on a right one. */
export function useDaySwipe(onSwipe: (direction: -1 | 1) => void) {
  const touch = useRef<{ x: number; y: number } | null>(null)
  const onTouchStart = (event: TouchEvent) => {
    const point = event.touches[0]
    touch.current = point ? { x: point.clientX, y: point.clientY } : null
  }
  const onTouchEnd = (event: TouchEvent) => {
    const start = touch.current
    const point = event.changedTouches[0]
    touch.current = null
    if (!start || !point) return
    const dx = point.clientX - start.x
    const dy = point.clientY - start.y
    if (Math.abs(dx) < SWIPE_DISTANCE || Math.abs(dx) < Math.abs(dy) * 1.5)
      return
    onSwipe(dx < 0 ? 1 : -1)
  }
  return { onTouchStart, onTouchEnd }
}
