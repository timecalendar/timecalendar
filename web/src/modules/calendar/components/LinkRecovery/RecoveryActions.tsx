import { useState } from "react"
import type { CalendarAddedHandler } from "../AddCalendarDialog/addCalendarTab"
import type { FailedImport } from "./failedImport"
import { RecoveryActionsUI } from "./RecoveryActionsUI"
import { useLinkImport } from "./useLinkImport"

/** Tries the next link with the name and the colour of the first one. */
export function RecoveryActions({
  failed,
  pasteReady,
  onDone,
  onFailed,
}: {
  failed: FailedImport
  pasteReady: boolean
  onDone: CalendarAddedHandler
  onFailed: (failed: FailedImport) => void
}) {
  const [error, setError] = useState<string | null>(null)
  const { start, pending } = useLinkImport({
    onDone,
    onFailed,
    onError: setError,
  })
  return (
    <RecoveryActionsUI
      // An empty field for each new failure.
      key={`${failed.pasted.url} ${failed.repeats}`}
      failed={failed}
      pasteReady={pasteReady}
      pending={pending}
      error={error}
      onTry={(url) => {
        setError(null)
        start({ ...failed.pasted, url }, failed)
      }}
    />
  )
}
