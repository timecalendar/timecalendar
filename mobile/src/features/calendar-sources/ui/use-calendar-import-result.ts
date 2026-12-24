import { useEffect, useRef, useState } from "react"

import {
  type CalendarSyncOutcome,
  useSyncCalendars,
} from "@/features/calendar/data"

export type CalendarImportResultPhase = "loading" | "failed" | "success"

export interface CalendarImportResultController {
  phase: CalendarImportResultPhase
  retry: () => void
}

interface ExecutionState {
  active: { current: boolean }
  inFlight: { current: boolean }
}

function executeSync(
  sync: ReturnType<typeof useSyncCalendars>["sync"],
  execution: ExecutionState,
  setPhase: (phase: CalendarImportResultPhase) => void,
  calendarId: string | undefined,
) {
  if (!execution.active.current || execution.inFlight.current) return
  execution.inFlight.current = true
  setPhase("loading")
  void sync({ freshAfterCurrent: true })
    .then((outcome) => {
      if (execution.active.current)
        setPhase(phaseForOutcome(outcome, calendarId))
    })
    .finally(() => {
      execution.inFlight.current = false
    })
}

function phaseForOutcome(
  outcome: CalendarSyncOutcome,
  calendarId: string | undefined,
): CalendarImportResultPhase {
  if (outcome.status !== "events-ready") return "failed"
  return calendarId === undefined || outcome.received.has(calendarId)
    ? "success"
    : "failed"
}

/**
 * Loads the classes after an import. A refresh can succeed without those of the
 * calendar that was imported, `calendarId`: that is a failure here.
 */
export function useCalendarImportResult(
  calendarId?: string,
): CalendarImportResultController {
  const { sync } = useSyncCalendars()
  const [phase, setPhase] = useState<CalendarImportResultPhase>("loading")
  const activeRef = useRef(true)
  const inFlightRef = useRef(false)
  const startedRef = useRef(false)

  useEffect(() => {
    activeRef.current = true
    return () => {
      activeRef.current = false
    }
  }, [])

  useEffect(() => {
    if (startedRef.current) return
    startedRef.current = true
    executeSync(
      sync,
      { active: activeRef, inFlight: inFlightRef },
      setPhase,
      calendarId,
    )
  }, [sync, calendarId])

  return {
    phase,
    retry: () =>
      executeSync(
        sync,
        { active: activeRef, inFlight: inFlightRef },
        setPhase,
        calendarId,
      ),
  }
}
