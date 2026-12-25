import {
  type ClassToMark,
  hideClass,
  hideSubject,
  type MarkUndo,
  type ShowAgain,
  showAgain,
  undoMarks,
} from "@/features/class-marks/data"
import { useRecordedAction } from "@/hooks/use-recorded-action"

export interface HideActions {
  /** Each returns whether it was saved: a screen stays open when it was not. */
  hideByUid: (target: ClassToMark) => boolean
  /** Hides every class of the subject that has this name at the school. */
  hideByName: (name: string) => boolean
  /** Saved whole or not at all. Gives what takes it back, nothing when it failed. */
  showAgain: (what: ShowAgain) => MarkUndo | undefined
  /** Takes back one action, and leaves what was hidden or shown since. */
  undo: (edits: MarkUndo) => boolean
  /** The last action was not saved. */
  failed: boolean
}

/** What a screen does with the hidden classes. A failure is reported here. */
export function useHideActions(): HideActions {
  const { run, failed } = useRecordedAction("hidden-events")
  return {
    hideByUid: (target) => run("hideByUid", () => void hideClass(target)),
    hideByName: (name) => run("hideByName", () => void hideSubject(name)),
    showAgain: (what) => {
      let edits: MarkUndo | undefined
      run("showAgain", () => {
        edits = showAgain(what)
      })
      return edits
    },
    undo: (edits) => run("undo", () => undoMarks(edits)),
    failed,
  }
}
