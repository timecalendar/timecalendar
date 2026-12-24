import { useState } from "react"

import { useCalendarV1ControllerRenameCalendar } from "@/api/generated/calendars/calendars"
import { useAccount } from "@/features/account/data/account-context"
import { isSignedIn } from "@/features/account/data/is-signed-in"
import { recordUnknownError } from "@/firebase"

import { hasOwnNames, setOwnName, updateName } from "./repository"

// The rename seam (TIM-392) — the ONLY import site of the generated
// `useCalendarV1ControllerRenameCalendar` mutation (B-1, the data/-only-seam
// rule), shaped like useAddCalendar: the hook owns its OWN pending/error state
// across the whole request → local-write chain rather than surfacing only the
// mutation's, because the chain is one user-visible operation.
//
// The name belongs to the student (D05) when they are signed in, and when they signed
// out and kept the data of the account. It is saved on this phone only, also offline:
// everybody who has the calendar would read a name sent to the server.
//
// Flow for a student who has no data of an account:
// PATCH /v1/calendars/{token} { name: trimmed } → CalendarForPublic →
// updateName(id, response.name).
//
// Persisting the RESPONSE's name, not the string the user typed, is the point
// (design D2): the server owns normalization, so echoing its answer makes the
// renaming device converge through the same rule every other device reaches at
// its next sync. Writing the typed value would leave this one installation
// holding a variant nobody else agrees with, and only where normalization bites.
//
// Observability split, mirroring the sync orchestrator: a REQUEST rejection is
// recoverable (offline, a server error, an unknown token — the dialog stays open
// and offers Retry, and nothing local changed) → isError only, NOT recordError.
// A failure of the local database is crash-worthy → recordUnknownError + isError,
// and nothing is sent when it cannot say whose name it is. The promise rejects either
// way so the dialog can hold its failure state.

export interface UseRenameCalendar {
  rename: (input: { id: string; token: string; name: string }) => Promise<void>
  isPending: boolean
  isError: boolean
  reset: () => void
}

async function onPhone<T>(work: () => T | Promise<T>): Promise<T> {
  try {
    return await work()
  } catch (error) {
    recordUnknownError(error, "user-calendars/rename")
    throw error
  }
}

export function useRenameCalendar(): UseRenameCalendar {
  const mutation = useCalendarV1ControllerRenameCalendar()
  const { client } = useAccount()
  const [isPending, setIsPending] = useState(false)
  const [isError, setIsError] = useState(false)

  const send = async (id: string, token: string, name: string) => {
    // Asked now: the student may have signed in or out since the page was drawn.
    if (await onPhone(() => isSignedIn(client.getState()) || hasOwnNames()))
      return onPhone(() => setOwnName(id, name))
    const calendar = await mutation.mutateAsync({ token, data: { name } })
    return onPhone(() => updateName(id, calendar.name))
  }

  const rename = ({
    id,
    token,
    name,
  }: {
    id: string
    token: string
    name: string
  }): Promise<void> => {
    setIsPending(true)
    setIsError(false)
    return send(id, token, name.trim()).then(
      () => setIsPending(false),
      (error: unknown) => {
        setIsPending(false)
        setIsError(true)
        throw error
      },
    )
  }

  const reset = (): void => {
    mutation.reset()
    setIsError(false)
    setIsPending(false)
  }

  return { rename, isPending, isError, reset }
}
