import { useCallback } from "react"

import { useRecordedAction } from "@/hooks/use-recorded-action"

import {
  addTask,
  removeTask,
  reorderTasks,
  setTaskDone,
  setTaskText,
} from "./repository"
import { useTasks } from "./tasks"
import type { ChecklistItem } from "./types"

const NO_ITEMS: ChecklistItem[] = []

/** The tasks of a class or an event, in the order the student gave them. */
export function useChecklist(eventUid: string): ChecklistItem[] {
  const { byEvent } = useTasks()
  return byEvent.get(eventUid.trim())?.map(({ item }) => item) ?? NO_ITEMS
}

export interface ChecklistActions {
  /** Append a blank item; returns its uuid. */
  add: () => string | undefined
  setContent: (uuid: string, content: string) => void
  setChecked: (uuid: string, isChecked: boolean) => void
  /** Swap with the previous item and persist the order. */
  moveUp: (uuid: string) => void
  /** Swap with the next item and persist the order. */
  moveDown: (uuid: string) => void
  /**
   * Persist a whole display order (uuids, top to bottom), as a drag drops it.
   * Resolves true iff the order persisted, so the caller can retract an
   * optimistic order the store never took.
   */
  reorder: (order: readonly string[]) => Promise<boolean>
  remove: (uuid: string) => void
  /** True after a write threw — the UI surfaces an accessible failure state. */
  failed: boolean
}

// The write controller of the checklist. The phone holds the only copy of these tasks,
// so a write that throws is recorded and shown (ADR 024 / decision 6).
export function useChecklistActions(
  eventUid: string,
  items: ChecklistItem[],
): ChecklistActions {
  const { run, failed } = useRecordedAction("event-checklists")

  // The uuid only when the task is saved: the caller focuses its row.
  const add = (): string | undefined => {
    let uuid: string | undefined
    run("add", () => {
      uuid = addTask(eventUid, "")
    })
    return uuid
  }

  const setContent = useCallback(
    (uuid: string, content: string) => {
      run("setContent", () => void setTaskText(uuid, content))
    },
    [run],
  )

  const setChecked = (uuid: string, isChecked: boolean) => {
    run("setChecked", () => void setTaskDone(uuid, isChecked))
  }

  const move = (uuid: string, delta: number) => {
    const order = items.map((item) => item.uuid)
    const from = order.indexOf(uuid)
    const to = from + delta
    if (from === -1 || to < 0 || to >= order.length) return
    order.splice(to, 0, ...order.splice(from, 1))
    run("reorder", () => reorderTasks(eventUid, order))
  }

  return {
    add,
    setContent,
    setChecked,
    moveUp: (uuid) => move(uuid, -1),
    moveDown: (uuid) => move(uuid, 1),
    reorder: (order) =>
      run("reorder", async () => reorderTasks(eventUid, order)),
    remove: (uuid) => {
      run("remove", () => void removeTask(uuid))
    },
    failed,
  }
}
