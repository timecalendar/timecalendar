import {
  type ImportFailure,
  isLoginCode,
  isSecret,
  LOGIN_CODE_FAILURE,
} from "@timecalendar/client-core/import-recovery"
import type { BarcodeScanningResult } from "expo-camera"
import { useEffect, useRef, useState } from "react"

import { haptics } from "@/design"
import {
  type AddOutcome,
  type CalendarImportFields,
  failureOf,
  parseScannedSource,
} from "@/features/calendar-sources/data"

export interface QrImportAttempt {
  url: string
  fields: CalendarImportFields
}

export type ScanRefusal = "notACalendar" | "sameCode"

type HandleBarcode = (result: BarcodeScanningResult) => void

export type QrImportController = {
  // The scanner is in front again, after the step that repairs a link.
  resume: () => void
} & (
  | {
      phase: "scanning"
      // Why the last code was refused on the spot.
      refusal: ScanRefusal | null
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
)

type QrImportState =
  | {
      phase: "scanning"
      refusal: ScanRefusal | null
      invalidScans: number
    }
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
  // The code gave no calendar: the step that says why, and what to do.
  repair: (url: string, failure: ImportFailure) => void
  openMethodChooser: () => void
  recordError: (error: unknown, context: string) => void
}

/** What is remembered of a login code: only that it was one. */
const LOGIN_CODE = "login_code"

const initialState: QrImportState = {
  phase: "scanning",
  refusal: null,
  invalidScans: 0,
}

export function useQrImportController({
  fields,
  addCalendarFromUrl,
  complete,
  repair,
  openMethodChooser,
  recordError,
}: UseQrImportControllerOptions): QrImportController {
  const [state, setReactState] = useState<QrImportState>(initialState)
  const stateRef = useRef<QrImportState>(initialState)
  const scanClaimedRef = useRef(false)
  const inFlightRef = useRef(false)
  const activeRef = useRef(true)
  const completedRef = useRef(false)
  // The codes that failed. The step after one can try it again, not the camera
  // that still sees it. For a login code, only that it was one.
  const refusedCodesRef = useRef<readonly string[]>([])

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

  // The scanner stays claimed until resume(): the camera still sees the code
  // while the next step slides in.
  const openRepair = (url: string, code: string, failure: ImportFailure) => {
    scanClaimedRef.current = true
    refusedCodesRef.current = [...refusedCodesRef.current, code]
    setState({
      phase: "scanning",
      refusal: null,
      invalidScans: invalidScans(),
    })
    repair(url, failure)
  }

  const resume = () => {
    if (stateRef.current.phase === "scanning") scanClaimedRef.current = false
  }

  // A scanner that comes back after an import starts its count again.
  const invalidScans = () =>
    stateRef.current.phase === "scanning" ? stateRef.current.invalidScans : 0

  const refuse = (refusal: ScanRefusal) => {
    setState({ phase: "scanning", refusal, invalidScans: invalidScans() + 1 })
    scanClaimedRef.current = false
  }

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

        const failure = failureOf(error)
        if (failure) {
          // The server can know more login codes than this version of the app.
          openRepair(
            attempt.url,
            isSecret(failure.reason) ? LOGIN_CODE : attempt.url,
            failure,
          )
          return
        }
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
    // It opens the account of the student: it is not sent, only explained.
    const isLogin = isLoginCode(result.data)
    const code = isLogin ? LOGIN_CODE : source?.url
    if (code !== undefined && refusedCodesRef.current.includes(code))
      return refuse("sameCode")
    if (isLogin) {
      haptics.warning()
      return openRepair("", LOGIN_CODE, LOGIN_CODE_FAILURE)
    }
    if (source === null) return refuse("notACalendar")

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
      resume,
      handleBarcode,
      retry,
      changeMethod,
    }
  }

  return { ...state, resume, handleBarcode }
}
