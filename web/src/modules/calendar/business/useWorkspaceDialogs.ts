import { useCallback, useState } from "react"
import type { AddCalendarTab, SavedCalendar } from "../types"

export type AddDialogState = {
  open: boolean
  tab: AddCalendarTab
  /** The missing calendar to add again. */
  replaces: SavedCalendar | null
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
    replaces: null,
    session: 0,
  })

  const openShortcuts = useCallback(() => setShortcutsOpen(true), [])
  const closeShortcuts = useCallback(() => setShortcutsOpen(false), [])
  const openSearch = useCallback(() => setSearchOpen(true), [])
  const closeSearch = useCallback(() => setSearchOpen(false), [])
  const openSubjects = useCallback(() => setSubjectsOpen(true), [])
  const closeSubjects = useCallback(() => setSubjectsOpen(false), [])
  const openHidden = useCallback(() => setHiddenOpen(true), [])
  const closeHidden = useCallback(() => setHiddenOpen(false), [])
  const openTasks = useCallback(() => setTasksOpen(true), [])
  const closeTasks = useCallback(() => setTasksOpen(false), [])
  const openAddDialog = useCallback(
    (tab: AddCalendarTab = "school", replaces: SavedCalendar | null = null) =>
      setAddDialog((current) => ({
        open: true,
        tab,
        replaces,
        session: current.session + 1,
      })),
    [],
  )
  const closeAddDialog = useCallback(
    () => setAddDialog((current) => ({ ...current, open: false })),
    [],
  )

  return {
    shortcutsOpen,
    openShortcuts,
    closeShortcuts,
    searchOpen,
    openSearch,
    closeSearch,
    subjectsOpen,
    openSubjects,
    closeSubjects,
    hiddenOpen,
    openHidden,
    closeHidden,
    tasksOpen,
    openTasks,
    closeTasks,
    addDialog,
    openAddDialog,
    closeAddDialog,
  }
}

export type WorkspaceDialogsState = ReturnType<typeof useWorkspaceDialogs>
