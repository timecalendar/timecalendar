import type { EventFields } from "@timecalendar/client-core/events"
import { useCallback, useEffect, useState } from "react"

import type { EventDate } from "@/features/calendar/data"
import {
  change as changeEvent,
  create as createEvent,
  getById,
  type PersonalEvent,
  remove as removeEvent,
} from "@/features/personal-events/data"
import { recordUnknownError } from "@/firebase"
import { useRecordedAction } from "@/hooks/use-recorded-action"

// The save/delete mutation hooks and the prefill loader (design D2/D6). Thin
// async wrappers over B1's repository: the screen only triggers them; all
// persistence is B1's. The error path is REAL here (unlike A1's infallible MMKV)
// — a device-local DB write can fail, so a rejection is recorded through the
// @/firebase observability seam (never swallowed) and surfaced to the screen as
// a failure flag.

// Nothing can write one date of an event that repeats yet. A write that names one fails,
// and says so: it must never change or delete the other dates.
function wholeEvent({ uid, day }: EventDate): string {
  if (day !== undefined) throw new Error("One date cannot be written alone")
  return uid
}

interface SaveEvent {
  create: (event: PersonalEvent) => Promise<boolean>
  change: (date: EventDate, fields: Partial<EventFields>) => Promise<boolean>
  failed: boolean
}

// Returns true on success; on rejection records the error and returns false (the
// screen shows error.saveFailed, and keeps what is typed).
export function useSaveEvent(): SaveEvent {
  const { run, failed } = useRecordedAction()

  const create = (event: PersonalEvent) =>
    run("Failed to save personal event", () => createEvent(event))
  const change = (date: EventDate, fields: Partial<EventFields>) =>
    run("Failed to save personal event", async () =>
      changeEvent(wholeEvent(date), fields),
    )

  return { create, change, failed }
}

interface DeleteEvent {
  remove: (date: EventDate) => Promise<boolean>
  failed: boolean
}

// Remove an event via the repository remove. Same error-path contract as save.
export function useDeleteEvent(): DeleteEvent {
  const { run, failed } = useRecordedAction()

  const remove = useCallback(
    (date: EventDate): Promise<boolean> =>
      run("Failed to delete personal event", async () =>
        removeEvent(wholeEvent(date)),
      ),
    [run],
  )

  return { remove, failed }
}

// Load an existing event for prefill (edit mode) as a discriminated state
// (G3-M11). The screen mounts the editor only once the event is `found`: an
// editor mounted with no `existing` in edit mode would save a brand-new event
// (buildEventFromForm mints a fresh uid) — a silent duplicate of a deleted or
// still-loading event — and remount jarringly when the prefill landed.
//   idle      create mode (no uid) — nothing to load
//   loading   the read for the CURRENT uid has not settled
//   found     the event exists
//   not-found the uid matches no event (deleted, or a stale link)
//   error     the read rejected — recorded through @/firebase, never swallowed
// The event has the hours of the date that is asked. The settled result is stored WITH
// its uid and day, so a change of either reads as `loading`
// immediately (no frame of the previous event), and setState happens only inside
// the async resolution (never synchronously in the effect body —
// react-hooks/set-state-in-effect), guarded by `active` so a stale fetch is
// dropped.
export type EventToEdit =
  | { status: "idle" | "loading" | "not-found" | "error"; event?: undefined }
  | { status: "found"; event: PersonalEvent }

type Settled = EventDate &
  (
    | { status: "not-found" | "error"; event?: undefined }
    | { status: "found"; event: PersonalEvent }
  )

export function useEventToEdit(uid?: string, day?: string): EventToEdit {
  const [settled, setSettled] = useState<Settled | undefined>(undefined)

  useEffect(() => {
    if (uid === undefined) {
      return
    }
    let active = true
    getById(uid, day)
      .then((loaded) => {
        if (!active) return
        setSettled(
          loaded === undefined
            ? { uid, day, status: "not-found" }
            : { uid, day, status: "found", event: loaded },
        )
      })
      .catch((error: unknown) => {
        recordUnknownError(error, "personal-events/loadEventToEdit")
        if (active) setSettled({ uid, day, status: "error" })
      })
    return () => {
      active = false
    }
  }, [uid, day])

  if (uid === undefined) return { status: "idle" }
  if (settled?.uid !== uid || settled.day !== day) return { status: "loading" }
  return settled.status === "found"
    ? { status: "found", event: settled.event }
    : { status: settled.status }
}
