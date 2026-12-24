import { useEffect, useEffectEvent } from "react"

import type { TaskUndo } from "@/features/event-checklists/data"

// The sheet that attaches a task closes at once, and the task list under it offers
// to undo.

export interface AttachedTask {
  uuid: string
  undo: TaskUndo
}

const listeners = new Set<(task: AttachedTask) => void>()

export function announceAttachedTask(task: AttachedTask): void {
  for (const listener of listeners) listener(task)
}

export function useAttachedTask(onAttached: (task: AttachedTask) => void) {
  const receive = useEffectEvent(onAttached)
  useEffect(() => {
    const listener = (task: AttachedTask) => receive(task)
    listeners.add(listener)
    return () => {
      listeners.delete(listener)
    }
  }, [])
}
