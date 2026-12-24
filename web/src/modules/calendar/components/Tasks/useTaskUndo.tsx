import { useState, type RefObject } from "react"
import { useSavedMessage } from "../../business/useSavedMessage"
import type { SavedEdit } from "../../store/calendarStore"
import { UndoNoticeUI } from "./UndoNoticeUI"

/** The undo of the last edit of a list, which gets the focus back after it. */
export function useTaskUndo(listRef: RefObject<HTMLElement | null>) {
  const savedMessage = useSavedMessage()
  const [last, setLast] = useState<{
    rank: number
    message: string
    edit: SavedEdit<unknown>
  } | null>(null)

  return {
    offerUndo: (edit: SavedEdit<unknown>, message: string) =>
      setLast((before) => ({
        rank: (before?.rank ?? 0) + 1,
        message: savedMessage(message),
        edit,
      })),
    undoNotice: last && (
      <UndoNoticeUI
        // Each edit gives the focus to its own undo.
        key={last.rank}
        message={last.message}
        onUndo={() => {
          listRef.current?.focus()
          setLast(null)
          void last.edit.undo()
        }}
      />
    ),
  }
}
