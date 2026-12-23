import { useEffect, useState } from "react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"
import { useWorkspaceStore } from "../../store/calendarStore"
import { WorkspaceBannerUI } from "./WorkspaceBannerUI"

export type WorkspaceNoticesProps = {
  /** The first visit's screen has its own line about the storage. */
  withoutStorage?: boolean
}

/** What the student must know when an edit is not, or cannot be, saved. */
export function WorkspaceNotices({ withoutStorage }: WorkspaceNoticesProps) {
  const { t } = useTranslation("calendar")
  const storage = useWorkspaceStore((state) => state.storage)
  const outdated = useWorkspaceStore((state) => state.outdated)
  const importFailed = useWorkspaceStore((state) => state.importFailed)
  const readFailed = useWorkspaceStore((state) => state.readFailed)
  const failure = useWorkspaceStore((state) => state.failure)
  const [dismissed, setDismissed] = useState(false)

  useEffect(() => {
    if (failure) toast.error(t(`storage.notSaved.${failure.reason}`))
  }, [failure, t])

  if (outdated || importFailed || readFailed)
    return (
      <WorkspaceBannerUI
        problem={outdated ? "outdated" : "notAllShown"}
        onReload={() => window.location.reload()}
      />
    )
  if (storage === "saved" || withoutStorage || dismissed) return null
  return (
    <WorkspaceBannerUI problem={storage} onDismiss={() => setDismissed(true)} />
  )
}
