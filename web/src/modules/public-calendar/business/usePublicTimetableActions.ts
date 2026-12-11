import { useNavigate } from "@tanstack/react-router"
import type { TFunction } from "i18next"
import { useRef } from "react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"
import type { SyncedCalendar } from "@/modules/calendar/types"
import { saveSharedCalendar } from "./saveToWorkspace"

const copyPageLink = async (t: TFunction<"publicCalendar">) => {
  try {
    await navigator.clipboard.writeText(window.location.href)
    toast.success(t("toast.linkCopied"))
  } catch {
    toast.error(t("toast.copyFailed"))
  }
}

/**
 * The shared timetable's actions: save it to the visitor's workspace and open
 * it there, print, copy the link. The token never reaches a toast.
 */
export function usePublicTimetableActions(
  synced: SyncedCalendar,
  syncedAt: string,
) {
  const { t } = useTranslation("publicCalendar")
  const navigate = useNavigate()
  const saving = useRef(false)
  const { name } = synced.calendar

  const openInWebApp = () => {
    if (saving.current) return
    saving.current = true
    try {
      const { existed } = saveSharedCalendar(synced, syncedAt)
      toast.success(
        existed
          ? t("toast.alreadySaved", { name })
          : t("toast.saved", { name }),
      )
      void navigate({ to: "/app" })
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : t("toast.saveFailed"),
      )
    } finally {
      saving.current = false
    }
  }

  return {
    onOpenInWebApp: openInWebApp,
    onPrint: () => window.print(),
    onCopyLink: () => void copyPageLink(t),
  }
}
