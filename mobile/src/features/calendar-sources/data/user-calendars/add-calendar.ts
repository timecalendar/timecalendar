import { isLoginCode } from "@timecalendar/client-core/import-recovery"
import { CALENDAR_NAME_MAX_LENGTH } from "@timecalendar/client-core/limits"
import { useEffect, useRef, useState } from "react"

import { calendarControllerFindCalendarByToken } from "@/api/generated/calendars/calendars"
import type { CalendarForPublic } from "@/api/generated/timeCalendar.schemas"
import { useAccount } from "@/features/account/data/account-context"
import { isSignedIn } from "@/features/account/data/is-signed-in"
// The sibling create seam, by its full @/ path (not "../create" — the parent-
// relative ban; not the data/ sub-barrel — that would close a barrel cycle since
// data/index re-exports this very sub-module).
import {
  type CalendarImportFields,
  useCreateCalendar,
} from "@/features/calendar-sources/data/create"
import { failureOf } from "@/features/calendar-sources/data/failed-import"

import { cancelPendingServerCalendarDelete } from "./pending-deletes"
import {
  addAgain,
  hasOwnNames,
  isAvailableAgain,
  nameToShare,
  upsert,
} from "./repository"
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
//
// Whose name it is follows ./rename.ts (D05): with the data of an account the server
// gets an empty one, and the typed one stays with the subscription.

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

/** `missing`: the subscription of a calendar that takes the new link. See `addAgain`. */
export function useAddCalendar(missing?: string): UseAddCalendar {
  const { createCalendar, reset: resetCreate } = useCreateCalendar()
  const { client } = useAccount()
  const [status, setStatus] = useState<AddCalendarStatus>("idle")
  const mountedRef = useRef(true)
  const inFlightRef = useRef<Promise<AddOutcome> | null>(null)
  const checkpointRef = useRef<{
    key: string
    url: string
    fields: CalendarImportFields
    token?: string
    /** The typed name, when the server did not get it. */
    ownName?: string | undefined
    dto?: CalendarForPublic
    outcome?: AddOutcome
  } | null>(null)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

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
        // Asked now: the student may have signed in or out since the page was drawn.
        const isOwn = isSignedIn(client.getState()) || hasOwnNames()
        const typed = checkpoint.fields.name
        const name = shared ?? (isOwn ? "" : typed)
        checkpoint.ownName = isOwn ? typed : undefined
        const created = await createCalendar(checkpoint.url, {
          ...checkpoint.fields,
          // A calendar can have a login code as its name: it is not sent again.
          name: isLoginCode(name)
            ? ""
            : name.slice(0, CALENDAR_NAME_MAX_LENGTH),
        })
        checkpoint.token = created.token
      }
      if (checkpoint.dto === undefined) {
        checkpoint.dto = await calendarControllerFindCalendarByToken(
          checkpoint.token,
        )
      }
      // The student left the import: a calendar must not come later by itself.
      if (!mountedRef.current) throw new Error("the import was left")
      cancelPendingServerCalendarDelete(checkpoint.dto.token)
      const calendar = fromCalendarForPublic(checkpoint.dto)
      let result: "added" | "availableAgain" = "added"
      if (missing)
        result = await addAgain(missing, calendar, checkpoint.ownName)
      else await upsert(calendar, checkpoint.ownName)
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
        // This link gave nothing to resume from, and it can be a login code.
        if (failureOf(error) !== null) {
          checkpointRef.current = null
          resetCreate()
        }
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
