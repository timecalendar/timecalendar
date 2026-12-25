import type { TFunction } from "i18next"

import {
  type ChecklistProgress,
  checklistProgressLabel,
} from "@/features/event-checklists"

/**
 * What a tile draws and does not write, for a screen reader: "Tâches terminées : 1 sur 2,
 * se répète". Undefined when there is nothing to say.
 */
export function eventStateLabel(
  t: TFunction,
  progress: ChecklistProgress | undefined,
  repeats: boolean,
): string | undefined {
  const tasks = checklistProgressLabel(t, progress)
  if (!repeats) return tasks
  const repeated = t("calendar.event.repeats")
  return tasks === undefined ? repeated : `${tasks}, ${repeated}`
}
