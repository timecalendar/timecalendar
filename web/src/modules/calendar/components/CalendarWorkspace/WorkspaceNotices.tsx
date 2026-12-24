import { useEffect, useState } from "react"
import { useTranslation } from "react-i18next"
import { useToast } from "@/lib/useToast"
import { useWorkspaceStore } from "../../store/calendarStore"
import { WorkspaceBannerUI } from "./WorkspaceBannerUI"

export type WorkspaceNoticesProps = {
  /** The first visit's screen has its own line about the storage. */
  withoutStorage?: boolean
}

/** What the student must know when an edit is not, or cannot be, saved. */
export function WorkspaceNotices({ withoutStorage }: WorkspaceNoticesProps) {
  const { t } = useTranslation(["calendar", "account"])
  const toast = useToast()
  const storage = useWorkspaceStore((state) => state.storage)
  const outdated = useWorkspaceStore((state) => state.outdated)
  const importFailed = useWorkspaceStore((state) => state.importFailed)
  const readFailed = useWorkspaceStore((state) => state.readFailed)
  const failure = useWorkspaceStore((state) => state.failure)
  const keptHere = useWorkspaceStore((state) => state.keptHere)
  const [dismissed, setDismissed] = useState(false)

  useEffect(() => {
    if (failure) toast.error(t(`storage.notSaved.${failure.reason}`))
  }, [failure, t, toast])
  useEffect(() => {
    if (keptHere) toast(t("account:tooLong.saved"))
  }, [keptHere, t, toast])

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
