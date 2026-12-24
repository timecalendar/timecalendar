import { useState } from "react"
import type { AddCalendarTab } from "../types"

export type AddDialogState = {
  open: boolean
  tab: AddCalendarTab
  /** Remounts the dialog (fresh forms) each time it opens. */
  session: number
}

/** Which of the workspace's dialogs and sheets are open. */
export function useWorkspaceDialogs() {
  const [shortcutsOpen, setShortcutsOpen] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const [subjectsOpen, setSubjectsOpen] = useState(false)
  const [hiddenOpen, setHiddenOpen] = useState(false)
  const [tasksOpen, setTasksOpen] = useState(false)
  const [addDialog, setAddDialog] = useState<AddDialogState>({
    open: false,
    tab: "school",
    session: 0,
  })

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
    hiddenOpen,
    openHidden: () => setHiddenOpen(true),
    closeHidden: () => setHiddenOpen(false),
    tasksOpen,
    openTasks: () => setTasksOpen(true),
    closeTasks: () => setTasksOpen(false),
    addDialog,
    openAddDialog: (tab: AddCalendarTab = "school") =>
      setAddDialog((current) => ({
        open: true,
        tab,
        session: current.session + 1,
      })),
    closeAddDialog: () =>
      setAddDialog((current) => ({ ...current, open: false })),
  }
}

export type WorkspaceDialogsState = ReturnType<typeof useWorkspaceDialogs>
