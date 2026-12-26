import { useEffect, useState } from "react"

import type { EventDate } from "@/features/calendar/data"
import {
  create as createEvent,
  EventChangedError,
  getById,
  type LostDate,
  type NewPersonalEvent,
  type PersonalEvent,
  refuseUnlessGone,
} from "@/features/personal-events/data"
import { askForNews } from "@/features/sync/data/pull"
import { recordUnknownError } from "@/firebase"
import { useRecordedAction } from "@/hooks/use-recorded-action"

// The hook that adds an event and the prefill loader (design D2/D6); a change and a
// deletion go through `edits`, which asks which dates of a series they are for. Thin
// async wrappers over B1's repository: the screen only triggers them; all
// persistence is B1's. The error path is REAL here (unlike A1's infallible MMKV)
// — a device-local DB write can fail, so a rejection is recorded through the
// @/firebase observability seam (never swallowed) and surfaced to the screen as
// a failure flag.

/** "changed": something of the lost date shows again, so nothing is written. */
type CreateOutcome = "saved" | "failed" | "changed"

interface CreateEvent {
  /** `lost` is the date that the event takes the place of, once it is gone. */
  create: (event: NewPersonalEvent, lost?: LostDate) => Promise<CreateOutcome>
  /** Why the last one was not written. */
  failure: Exclude<CreateOutcome, "saved"> | null
}

/** Gives whether the event was written. */
async function createUnlessBack(
  event: NewPersonalEvent,
  lost: LostDate | undefined,
): Promise<boolean> {
  try {
    await createEvent(event, lost && ((tx) => refuseUnlessGone(tx, lost)))
    return true
  } catch (error) {
    if (error instanceof EventChangedError) return false
    throw error
  }
}

// On rejection records the error and says "failed" (the screen shows error.saveFailed,
// and keeps what is typed).
export function useCreateEvent(): CreateEvent {
  const { run, failed } = useRecordedAction()
  const [isChanged, setIsChanged] = useState(false)

  const create = async (
    event: NewPersonalEvent,
    lost?: LostDate,
  ): Promise<CreateOutcome> => {
    let isWritten = false
    const isRun = await run("Failed to save personal event", async () => {
      isWritten = await createUnlessBack(event, lost)
    })
    setIsChanged(isRun && !isWritten)
    if (!isRun) return "failed"
    return isWritten ? "saved" : "changed"
  }

  return { create, failure: failed ? "failed" : isChanged ? "changed" : null }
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
        // Another device can have changed it since. The form does not wait for the
        // answer. A link can also name a class, or nothing: this asks nothing then.
        if (loaded !== undefined) askForNews()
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
