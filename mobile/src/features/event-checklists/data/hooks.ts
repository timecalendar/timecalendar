import { useRef, useState } from "react"

import { eventKey } from "@/features/calendar/data/event-date"
import { EventChangedError } from "@/features/personal-events/data"
import { useRecordedAction } from "@/hooks/use-recorded-action"

import {
  addTask,
  removeTask,
  reorderTasks,
  setTaskDone,
  setTaskText,
  setTextOfTaskLeft,
  type TaskTarget,
} from "./repository"
import { useTasks } from "./tasks"
import type { ChecklistItem } from "./types"

const NO_ITEMS: ChecklistItem[] = []

/**
 * The tasks that a class or an event shows, in the order the student gave them. For a
 * date of a series, `day` is the day in its name.
 */
export function useChecklist(eventUid: string, day?: string): ChecklistItem[] {
  const { byDate } = useTasks()
  return (
    byDate
      .get(eventKey({ uid: eventUid.trim(), day }))
      ?.map(({ item }) => item) ?? NO_ITEMS
  )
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
  /**
   * Tasks that are gone, whose new text could not be saved: it stays in its field, until
   * it is saved or removed.
   */
  unsaved: readonly ChecklistItem[]
  /** A text that the student typed is saved nowhere: it goes away with its screen. */
  hasUnsavedText: boolean
  /** True after a write threw — the UI surfaces an accessible failure state. */
  failed: boolean
  /** It threw because the date is not the one of the screen any more. */
  hasChanged: boolean
}

// The write controller of the checklist. The phone holds the only copy of these tasks,
// so a write that throws is recorded and shown (ADR 024 / decision 6). `isAway`: the date
// shows no more, and its screen is about to close.
export function useChecklistActions(
  target: TaskTarget,
  items: ChecklistItem[],
  isAway = false,
): ChecklistActions {
  const { run, failed, error } = useRecordedAction("event-checklists")
  const [held, setHeld] = useState<readonly ChecklistItem[]>([])
  const unsaved = held.filter(
    ({ uuid }) => !items.some((item) => item.uuid === uuid),
  )
  // A field can still send its text after its date went away. By task: a text that is
  // saved for one says nothing of the others.
  const [refused, setRefused] = useState<readonly string[]>([])
  const noteText = (uuid: string, isSaved: boolean) =>
    setRefused((current) => {
      const others = current.filter((one) => one !== uuid)
      if (!isSaved) return [...others, uuid]
      return others.length < current.length ? others : current
    })
  // The same after the student removed its task.
  const removed = useRef(new Set<string>())

  // The uuid only when the task is saved: the caller focuses its row.
  const add = (): string | undefined => {
    if (isAway) return undefined
    let uuid: string | undefined
    run("add", () => {
      uuid = addTask(target, "")
    })
    return uuid
  }

  const setContent = (uuid: string, content: string) => {
    if (removed.current.has(uuid)) return
    if (isAway) {
      let isKept = false
      run("setContent", () => {
        isKept = setTextOfTaskLeft(uuid, content)
      })
      noteText(uuid, isKept)
      return
    }
    const item = [...items, ...unsaved].find((one) => one.uuid === uuid)
    const isSaved = run(
      "setContent",
      () => void setTaskText(uuid, content, item && { item, target }),
    )
    if (isSaved) noteText(uuid, true)
    setHeld((current) => {
      const others = current.filter((one) => one.uuid !== uuid)
      if (!isSaved && item) return [...others, { ...item, content }]
      return others.length < current.length ? others : current
    })
  }

  const setChecked = (uuid: string, isChecked: boolean) => {
    if (isAway) return
    run("setChecked", () => void setTaskDone(uuid, isChecked))
  }

  // A changed date can also show the tasks of its series: each event keeps its own order.
  const saveOrder = (order: readonly string[]) => {
    for (const owner of new Set(items.map((item) => item.eventUid)))
      reorderTasks(owner, order)
  }

  const move = (uuid: string, delta: number) => {
    if (isAway) return
    const order = items.map((item) => item.uuid)
    const from = order.indexOf(uuid)
    const to = from + delta
    if (from === -1 || to < 0 || to >= order.length) return
    order.splice(to, 0, ...order.splice(from, 1))
    run("reorder", () => saveOrder(order))
  }

  return {
    add,
    setContent,
    setChecked,
    moveUp: (uuid) => move(uuid, -1),
    moveDown: (uuid) => move(uuid, 1),
    reorder: async (order) =>
      !isAway && run("reorder", async () => saveOrder(order)),
    remove: (uuid) => {
      if (isAway) return
      if (!run("remove", () => void removeTask(uuid))) return
      removed.current.add(uuid)
      noteText(uuid, true)
      setHeld((current) => current.filter((one) => one.uuid !== uuid))
    },
    unsaved,
    hasUnsavedText: refused.length > 0 || unsaved.length > 0,
    failed,
    hasChanged: error instanceof EventChangedError,
  }
}
