import { startOfDay } from "date-fns"
import { useEffect, useState } from "react"

/** The current time, refreshed every `intervalMs` (30 s by default). */
export function useNow(intervalMs = 30_000): Date {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), intervalMs)
    return () => window.clearInterval(id)
  }, [intervalMs])
  return now
}

/**
 * The current local day (00:00), updated only when the calendar date rolls over
 * at midnight so day-granularity views (like the mini month) do not re-render
 * every 30 s.
 */
export function useToday(): Date {
  const [today, setToday] = useState(() => startOfDay(new Date()))
  useEffect(() => {
    let timer = 0
    const schedule = () => {
      const now = new Date()
      const nextMidnight = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate() + 1,
      )
      const delay = Math.max(1000, nextMidnight.getTime() - now.getTime() + 50)
      timer = window.setTimeout(() => {
        const nextDay = startOfDay(new Date())
        setToday((prev) =>
          prev.getTime() === nextDay.getTime() ? prev : nextDay,
        )
        schedule()
      }, delay)
    }
    schedule()
    return () => window.clearTimeout(timer)
  }, [])
  return today
}
