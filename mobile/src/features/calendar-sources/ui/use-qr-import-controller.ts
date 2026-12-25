import type { BarcodeScanningResult } from "expo-camera"
import { useEffect, useRef, useState } from "react"

import { haptics } from "@/design"
import {
  type AddOutcome,
  type CalendarImportFields,
  parseScannedSource,
} from "@/features/calendar-sources/data"

export interface QrImportAttempt {
  url: string
  fields: CalendarImportFields
}

type HandleBarcode = (result: BarcodeScanningResult) => void

export type QrImportController =
  | {
      phase: "scanning"
      invalidPayload: boolean
      // Counts every rejected scan, so the screen can re-surface its notice
      // for a later bad code after the previous one auto-dismissed.
      invalidScans: number
      handleBarcode: HandleBarcode
    }
  | {
      phase: "importing"
      attempt: QrImportAttempt
      handleBarcode: HandleBarcode
    }
  | {
      phase: "failed"
      attempt: QrImportAttempt
      handleBarcode: HandleBarcode
      retry: () => void
      changeMethod: () => void
    }
  | {
      phase: "completed"
      handleBarcode: HandleBarcode
    }

type QrImportState =
  | { phase: "scanning"; invalidPayload: boolean; invalidScans: number }
  | { phase: "importing"; attempt: QrImportAttempt }
  | { phase: "failed"; attempt: QrImportAttempt }
  | { phase: "completed" }

interface UseQrImportControllerOptions {
  fields: CalendarImportFields
  addCalendarFromUrl: (
    url: string,
    fields: CalendarImportFields,
  ) => Promise<AddOutcome>
  complete: (outcome: AddOutcome) => void
  openMethodChooser: () => void
  recordError: (error: unknown, context: string) => void
}

const initialState: QrImportState = {
  phase: "scanning",
  invalidPayload: false,
  invalidScans: 0,
}

export function useQrImportController({
  fields,
  addCalendarFromUrl,
  complete,
  openMethodChooser,
  recordError,
}: UseQrImportControllerOptions): QrImportController {
  const [state, setReactState] = useState<QrImportState>(initialState)
  const stateRef = useRef<QrImportState>(initialState)
  const scanClaimedRef = useRef(false)
  const inFlightRef = useRef(false)
  const activeRef = useRef(true)
  const completedRef = useRef(false)

  const setState = (nextState: QrImportState) => {
    stateRef.current = nextState
    setReactState(nextState)
  }

  useEffect(() => {
    activeRef.current = true
    return () => {
      activeRef.current = false
    }
  }, [])

  const runAttempt = (attempt: QrImportAttempt) => {
    if (!activeRef.current || completedRef.current || inFlightRef.current) {
      return
    }

    inFlightRef.current = true
    setState({ phase: "importing", attempt })

    void addCalendarFromUrl(attempt.url, attempt.fields)
      .then((outcome) => {
        if (!activeRef.current || completedRef.current) return

        completedRef.current = true
        setState({ phase: "completed" })
        complete(outcome)
      })
      .catch((error: unknown) => {
        if (!activeRef.current || completedRef.current) return

        recordError(error, "calendar-sources/qr-scan")
        setState({ phase: "failed", attempt })
      })
      .finally(() => {
        inFlightRef.current = false
      })
  }

  const handleBarcode = (result: BarcodeScanningResult) => {
    if (
      stateRef.current.phase !== "scanning" ||
      scanClaimedRef.current ||
      inFlightRef.current ||
      completedRef.current ||
      !activeRef.current
    ) {
      return
    }

    scanClaimedRef.current = true
    const source = parseScannedSource(result.data)
    if (source === null) {
      const previous = stateRef.current
      setState({
        phase: "scanning",
        invalidPayload: true,
        invalidScans:
          (previous.phase === "scanning" ? previous.invalidScans : 0) + 1,
      })
      scanClaimedRef.current = false
      return
    }

    // The camera locked onto a calendar: confirm it physically, since the
    // viewfinder is where the user is looking, not the status text.
    haptics.success()
    const attempt: QrImportAttempt = {
      url: source.url,
      fields: { ...fields },
    }
    runAttempt(attempt)
  }

  const retry = () => {
    const currentState = stateRef.current
    if (currentState.phase !== "failed" || inFlightRef.current) return
    runAttempt(currentState.attempt)
  }

  const changeMethod = () => {
    if (
      !activeRef.current ||
      stateRef.current.phase !== "failed" ||
      inFlightRef.current
    )
      return
    // A dismissed source screen must not accept a stale Retry or second navigation.
    activeRef.current = false
    openMethodChooser()
  }

  if (state.phase === "failed") {
    return {
      ...state,
      handleBarcode,
      retry,
      changeMethod,
    }
  }

  return { ...state, handleBarcode }
}
