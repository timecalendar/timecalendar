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
  onOtherGroups,
}: {
  failed: FailedImport
  pasteReady: boolean
  onDone: CalendarAddedHandler
  onOtherGroups: () => void
}) {
  const [error, setError] = useState<string | null>(null)
  const { start, pending } = useLinkImport({ onDone, onError: setError })
  const tryLink = (url: string, groups?: string[]) => {
    setError(null)
    void start({ ...failed.pasted, url, groups })
  }
  return (
    <RecoveryActionsUI
      // An empty field for each new failure.
      key={failed.failedBefore}
      failed={failed}
      pasteReady={pasteReady}
      pending={pending}
      error={error}
      onNewLink={(url) => tryLink(url)}
      onTryAgain={() => tryLink(failed.pasted.url, failed.pasted.groups)}
      onOtherGroups={onOtherGroups}
    />
  )
}
