import {
  type ImportFailure,
  isLoginCode,
  LOGIN_CODE_FAILURE,
} from "@timecalendar/client-core/import-recovery"
import { useEffect, useRef, useState } from "react"

import { haptics } from "@/design"
import {
  failureOf,
  nextFailedImport,
  normalizeCalendarUrl,
  useAddCalendar,
} from "@/features/calendar-sources/data"
import { useImportCreateFields, useImportDraft } from "@/features/onboarding"
import { recordUnknownError } from "@/firebase"

import { closeKeyboard } from "./close-keyboard"
import { showImportResult } from "./show-import-result"

/** Tries a link of the student. The first try and each repair use it. */
export function useLinkImport({
  onNoCalendar,
}: {
  /** The link gave no calendar: the repair step has the reason. */
  onNoCalendar?: (failure: ImportFailure) => void
} = {}) {
  const { missingSubscriptionId, failedImport, setFailedImport } =
    useImportDraft()
  const { addCalendarFromUrl } = useAddCalendar(missingSubscriptionId)
  const fields = useImportCreateFields()
  const [pending, setPending] = useState(false)
  // A problem of TimeCalendar or of the network, that says nothing of the link.
  const [brokenUrl, setBrokenUrl] = useState<string | null>(null)
  const activeRef = useRef(true)
  const inFlightRef = useRef(false)

  useEffect(() => {
    activeRef.current = true
    return () => {
      activeRef.current = false
    }
  }, [])

  const explain = async (url: string, failure: ImportFailure) => {
    await closeKeyboard()
    if (!activeRef.current) return
    haptics.error()
    setFailedImport((last) => nextFailedImport(last, url, failure))
    onNoCalendar?.(failure)
  }

  const start = (text: string) => {
    if (inFlightRef.current) return
    // Not sent: without an answer, the code would stay in the field.
    if (isLoginCode(text)) {
      inFlightRef.current = true
      setBrokenUrl(null)
      void explain("", LOGIN_CODE_FAILURE).finally(() => {
        inFlightRef.current = false
      })
      return
    }
    // What is not a link goes as it is: the server corrects it, or tells what
    // it is.
    const normalized = normalizeCalendarUrl(text)
    const url = normalized.kind === "valid" ? normalized.url : text.trim()
    inFlightRef.current = true
    setPending(true)
    setBrokenUrl(null)
    void addCalendarFromUrl(url, {
      ...fields,
      ...(failedImport ? { firstFailure: failedImport.firstFailure } : {}),
    })
      .then((outcome) => {
        if (!activeRef.current) return
        haptics.success()
        showImportResult(outcome)
      })
      .catch(async (error: unknown) => {
        if (!activeRef.current) return
        const failure = failureOf(error)
        if (failure) return explain(url, failure)
        haptics.error()
        recordUnknownError(error, "calendar-sources/ical-import")
        setBrokenUrl(url)
      })
      .finally(() => {
        inFlightRef.current = false
        if (activeRef.current) setPending(false)
      })
  }

  return { start, pending, brokenUrl }
}
