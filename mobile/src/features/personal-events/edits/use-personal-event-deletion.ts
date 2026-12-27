import type { ReactNode } from "react"

import { haptics } from "@/design"
import type { DateOnScreen, LastShown } from "@/features/personal-events/data"

import type { EditOutcome } from "./run-edit"
import {
  type PersonalEventEditFailure,
  usePersonalEventEdit,
} from "./use-personal-event-edit"

interface PersonalEventDeletion {
  /** Asks first, in any case. */
  requestDelete: (
    date: DateOnScreen,
    title: string,
  ) => Promise<EditOutcome | "failed">
  /** Where the question of Android shows. */
  question: ReactNode
  /** Why the last one was not written. */
  failure: PersonalEventEditFailure["reason"] | null
}

/** The "Delete" command of a menu, a swipe or a header. The form has its own row. */
export function usePersonalEventDeletion(options?: {
  isAway: boolean
  shown: LastShown | null
}): PersonalEventDeletion {
  const { start, question, failure } = usePersonalEventEdit(options)

  const requestDelete = async (date: DateOnScreen, title: string) => {
    haptics.warning()
    const outcome = await start({ date, title, edit: { do: "delete" } })
    if (outcome === "saved") haptics.success()
    else if (outcome !== "cancelled") haptics.error()
    return outcome
  }

  return { requestDelete, question, failure: failure?.reason ?? null }
}
