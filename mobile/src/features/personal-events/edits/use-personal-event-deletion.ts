import type { ReactNode } from "react"

import { haptics } from "@/design"
import type { DateOnScreen } from "@/features/personal-events/data"

import type { EditOutcome } from "./run-edit"
import { usePersonalEventEdit } from "./use-personal-event-edit"

interface PersonalEventDeletion {
  /** Asks first, in any case. */
  requestDelete: (
    date: DateOnScreen,
    title: string,
  ) => Promise<EditOutcome | "failed">
  /** Where the question of Android shows. */
  question: ReactNode
  failed: boolean
}

/** The "Delete" command of a menu, a swipe or a header. The form has its own row. */
export function usePersonalEventDeletion(options?: {
  isAway: boolean
}): PersonalEventDeletion {
  const { start, question, failure } = usePersonalEventEdit(options)

  const requestDelete = async (date: DateOnScreen, title: string) => {
    haptics.warning()
    const outcome = await start({ date, title, edit: { do: "delete" } })
    if (outcome === "saved") haptics.success()
    else if (outcome !== "cancelled") haptics.error()
    return outcome
  }

  return { requestDelete, question, failed: failure !== null }
}
