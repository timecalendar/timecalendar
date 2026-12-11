import { useEffect, useRef, useState } from "react"

import { haptics } from "@/design"
import type { CalendarSyncOutcome } from "@/features/calendar/data"

/** How long the post-refresh confirmation pill stays visible before fading out. */
export const CALENDAR_REFRESH_FEEDBACK_MS = 2400

/**
 * Coordinates user-initiated calendar refreshes on CalendarScreen.
 *
 * Keeps manual-refresh feedback (in-progress hairline indicator, light haptic
 * tick, and auto-dismissing confirmation pill) strictly scoped to refreshes
 * triggered by the user, so silent startup/foreground auto-syncs never flash
 * the confirmation pill and failed syncs stay with `ErrorNotice`.
 */
export function useManualCalendarRefresh({
  sync,
  isSyncing,
}: {
  sync: () => Promise<CalendarSyncOutcome>
  isSyncing: boolean
}) {
  const [isManualRefreshing, setIsManualRefreshing] = useState(false)
  const [updatedNoticeKey, setUpdatedNoticeKey] = useState<number | null>(null)
  const mountedRef = useRef(true)
  const inFlightRef = useRef(false)
  const noticeCounterRef = useRef(0)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  useEffect(() => {
    if (updatedNoticeKey === null) return
    const timer = setTimeout(() => {
      setUpdatedNoticeKey(null)
    }, CALENDAR_REFRESH_FEEDBACK_MS)
    return () => clearTimeout(timer)
  }, [updatedNoticeKey])

  const triggerRefresh = () => {
    if (inFlightRef.current || isSyncing) return
    const pending = sync()
    if (pending == null || typeof pending.then !== "function") return
    inFlightRef.current = true
    setUpdatedNoticeKey(null)
    setIsManualRefreshing(true)
    void pending
      .then(
        (outcome) => {
          if (!mountedRef.current) return
          if (
            outcome?.status === "events-ready" &&
            outcome.metadata === "current"
          ) {
            haptics.selection()
            noticeCounterRef.current += 1
            setUpdatedNoticeKey(noticeCounterRef.current)
          }
        },
        () => {
          // Sync failures are surfaced by ErrorNotice; do not show success feedback.
        },
      )
      .finally(() => {
        inFlightRef.current = false
        if (mountedRef.current) setIsManualRefreshing(false)
      })
  }

  return {
    isRefreshing: isSyncing || isManualRefreshing,
    updatedNoticeKey,
    triggerRefresh,
  }
}
