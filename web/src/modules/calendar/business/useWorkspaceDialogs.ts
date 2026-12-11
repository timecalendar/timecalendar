import { useEffect, useState } from "react"
import type { AddCalendarTab } from "../types"
import { extractCalendarToken } from "./calendarToken"

const IMPORT_HASH = /^#import=([A-Za-z0-9_-]{6,128})$/

/** A `/c/<token>` link lands here as `/app#import=<token>`. */
const readSharedImport = () =>
  typeof window === "undefined"
    ? null
    : extractCalendarToken(IMPORT_HASH.exec(window.location.hash)?.[1] ?? "")

export type AddDialogState = {
  open: boolean
  tab: AddCalendarTab
  shared: string
  /** Remounts the dialog (fresh forms) each time it opens. */
  session: number
}

/** Which of the workspace's dialogs and sheets are open. */
export function useWorkspaceDialogs() {
  const [shortcutsOpen, setShortcutsOpen] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const [subjectsOpen, setSubjectsOpen] = useState(false)
  const [addDialog, setAddDialog] = useState<AddDialogState>(() => {
    const shared = readSharedImport()
    return shared
      ? { open: true, tab: "shared", shared, session: 1 }
      : { open: false, tab: "school", shared: "", session: 0 }
  })

  // The shared token has been read: keep it out of the address bar.
  useEffect(() => {
    if (IMPORT_HASH.test(window.location.hash))
      window.history.replaceState(
        window.history.state,
        "",
        window.location.pathname + window.location.search,
      )
  }, [])

  return {
    shortcutsOpen,
    openShortcuts: () => setShortcutsOpen(true),
    closeShortcuts: () => setShortcutsOpen(false),
    searchOpen,
    openSearch: () => setSearchOpen(true),
    closeSearch: () => setSearchOpen(false),
    subjectsOpen,
    openSubjects: () => setSubjectsOpen(true),
    closeSubjects: () => setSubjectsOpen(false),
    addDialog,
    openAddDialog: (tab: AddCalendarTab = "school", shared = "") =>
      setAddDialog((current) => ({
        open: true,
        tab,
        shared,
        session: current.session + 1,
      })),
    closeAddDialog: () =>
      setAddDialog((current) => ({ ...current, open: false })),
  }
}

export type WorkspaceDialogsState = ReturnType<typeof useWorkspaceDialogs>
