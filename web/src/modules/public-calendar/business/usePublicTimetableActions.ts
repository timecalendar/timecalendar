import { useNavigate } from "@tanstack/react-router"
import { useRef } from "react"
import { toast } from "sonner"
import type { SyncedCalendar } from "@/modules/calendar/types"
import { saveSharedCalendar } from "./saveToWorkspace"

const copyPageLink = async () => {
  try {
    await navigator.clipboard.writeText(window.location.href)
    toast.success("Lien copié")
  } catch {
    toast.error("Impossible de copier le lien")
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
          ? `« ${name} » est déjà dans votre espace`
          : `« ${name} » ajouté à votre espace`,
      )
      void navigate({ to: "/app" })
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Impossible d’ajouter ce calendrier",
      )
    } finally {
      saving.current = false
    }
  }

  return {
    onOpenInWebApp: openInWebApp,
    onPrint: () => window.print(),
    onCopyLink: () => void copyPageLink(),
  }
}
