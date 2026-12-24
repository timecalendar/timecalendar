import { CALENDAR_NAME_MAX_LENGTH } from "@timecalendar/client-core/limits"
import { useEffect, useRef, useState } from "react"

import { calendarControllerFindCalendarByToken } from "@/api/generated/calendars/calendars"
import type { CalendarForPublic } from "@/api/generated/timeCalendar.schemas"
// The sibling create seam, by its full @/ path (not "../create" — the parent-
// relative ban; not the data/ sub-barrel — that would close a barrel cycle since
// data/index re-exports this very sub-module).
import {
  type CalendarImportFields,
  useCreateCalendar,
} from "@/features/calendar-sources/data/create"

import { cancelPendingServerCalendarDelete } from "./pending-deletes"
import { addAgain, isAvailableAgain, nameToShare, upsert } from "./repository"
import { fromCalendarForPublic } from "./types"

// The SHARED persist seam (design D6) — the ONE persistence code path both the QR
// scan and the iCal-URL screens use to durably store an added calendar. The flow
// is token → resolve → upsert:
//   POST /calendars { url }                 → { token }  (the create seam)
//   GET  /calendars/by-token/{token}        → CalendarForPublic  (resolve metadata)
//   fromCalendarForPublic(dto)              → domain UserCalendar
//   upsert(calendar)                        → durable user_calendars row (by id)
//
// It lives in data/ and keeps the generated-hook + generated-resolve calls inside
// data/ (B-1, the data/-only-seam rule). The full chain (create → resolve →
// upsert) is one operation, so the hook owns its OWN pending/error state rather
// than surfacing only the POST mutation's — `isPending` stays true across the
// resolve + upsert, and `isError` reflects a failure at ANY step (writes CAN
// fail, unlike the infallible ephemeral holder this replaces). The promise still
// rejects so the screen records via @/firebase + surfaces an accessible failure.

export type AddOutcome =
  /** The id of the calendar that came. */
  | { outcome: "added"; calendarId: string }
  /** The missing calendar is there again. Nothing was replaced. */
  | { outcome: "availableAgain" }

export interface UseAddCalendar {
  addCalendarFromUrl: (
    url: string,
    fields: CalendarImportFields,
  ) => Promise<AddOutcome>
  isPending: boolean
  isError: boolean
  reset: () => void
}

type AddCalendarStatus = "idle" | "pending" | "error"

/** `missing`: the subscription of a calendar that the server no longer has. */
export function useAddCalendar(missing?: string): UseAddCalendar {
  const { createCalendar, reset: resetCreate } = useCreateCalendar()
  const [status, setStatus] = useState<AddCalendarStatus>("idle")
  const mountedRef = useRef(true)
  const inFlightRef = useRef<Promise<AddOutcome> | null>(null)
  const checkpointRef = useRef<{
    key: string
    url: string
    fields: CalendarImportFields
    token?: string
    dto?: CalendarForPublic
    outcome?: AddOutcome
  } | null>(null)

  useEffect(
    () => () => {
      mountedRef.current = false
    },
    [],
  )

  const addCalendarFromUrl = (
    url: string,
    fields: CalendarImportFields,
  ): Promise<AddOutcome> => {
    // Exclude a second invocation synchronously, before React can publish a
    // pending render. Retry observes the same promise and cannot overtake it.
    if (inFlightRef.current !== null) return inFlightRef.current

    const normalizedUrl = url.trim()
    const fieldSnapshot = { ...fields }
    const key = JSON.stringify([
      normalizedUrl,
      fieldSnapshot.name,
      fieldSnapshot.schoolId ?? null,
      fieldSnapshot.schoolName ?? null,
    ])
    if (checkpointRef.current?.key !== key) {
      checkpointRef.current = {
        key,
        url: normalizedUrl,
        fields: fieldSnapshot,
      }
    }
    const checkpoint = checkpointRef.current
    if (checkpoint.outcome) return Promise.resolve(checkpoint.outcome)

    if (mountedRef.current) {
      setStatus("pending")
    }

    const work = Promise.resolve().then(async () => {
      if (checkpoint.token === undefined) {
        if (missing && (await isAvailableAgain(missing)))
          return (checkpoint.outcome = { outcome: "availableAgain" })
        const shared = missing ? await nameToShare(missing) : undefined
        const name =
          shared?.slice(0, CALENDAR_NAME_MAX_LENGTH) ?? checkpoint.fields.name
        const created = await createCalendar(checkpoint.url, {
          ...checkpoint.fields,
          name,
        })
        checkpoint.token = created.token
      }
      if (checkpoint.dto === undefined) {
        checkpoint.dto = await calendarControllerFindCalendarByToken(
          checkpoint.token,
        )
      }
      cancelPendingServerCalendarDelete(checkpoint.dto.token)
      const calendar = fromCalendarForPublic(checkpoint.dto)
      let result: "added" | "availableAgain" = "added"
      if (missing) result = await addAgain(missing, calendar)
      else await upsert(calendar)
      checkpoint.outcome =
        result === "added"
          ? { outcome: result, calendarId: calendar.id }
          : { outcome: result }
      return checkpoint.outcome
    })
    const settle = (nextStatus: AddCalendarStatus) => {
      inFlightRef.current = null
      if (mountedRef.current) setStatus(nextStatus)
    }
    const operation = work.then(
      (outcome) => {
        settle("idle")
        return outcome
      },
      (error: unknown) => {
        settle("error")
        throw error
      },
    )
    inFlightRef.current = operation
    return operation
  }

  const reset = (): void => {
    checkpointRef.current = null
    resetCreate()
    if (mountedRef.current) setStatus("idle")
  }

  return {
    addCalendarFromUrl,
    isPending: status === "pending",
    isError: status === "error",
    reset,
  }
}
