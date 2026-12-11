import { toast } from "sonner"
import type { ExamResolution } from "../../business/examDetection"
import {
  useWorkspaceActions,
  useWorkspaceStore,
} from "../../store/calendarStore"
import type { WorkspaceEvent } from "../../types"

export type ExamMenuItem = {
  key: string
  label: string
  /** Resets a subject rule rather than acting on the exam status. */
  reset?: boolean
  run: () => void
}

/**
 * The "Options du cours" choices for a course's exam status: mark, dismiss or
 * restore it, for this session or for every session of its subject.
 */
export function useExamMenuItems(
  event: WorkspaceEvent,
  resolution: ExamResolution,
  occurrenceCount: number,
): ExamMenuItem[] {
  const examOverrides = useWorkspaceStore((state) => state.examOverrides)
  const actions = useWorkspaceActions()
  const rawTitle = event.originalTitle ?? event.title
  const hasSubject = rawTitle.trim() !== ""
  const { isExam, isOverridden, source } = resolution
  const items: ExamMenuItem[] = []
  const add = (when: boolean, item: ExamMenuItem) => {
    if (when) items.push(item)
  }

  const dismissAuto = (scope: "occurrence" | "subject") => {
    const snapshot = examOverrides
    if (scope === "subject") actions.dismissExamBySubject(rawTitle, event.uid)
    else actions.dismissExamByUid(event.uid)
    toast("Retiré des examens", {
      action: {
        label: "Annuler",
        onClick: () => actions.restoreExamOverrides(snapshot),
      },
    })
  }
  const markSubject = () => {
    actions.markExamBySubject(rawTitle, event.uid)
    toast.success("Toutes les séances marquées comme examens")
  }

  // Not an exam yet: suggest marking it.
  add(!isExam && !isOverridden, {
    key: "mark",
    label: "Marquer comme examen",
    run: () => {
      actions.markExamByUid(event.uid)
      toast.success("Marqué comme examen")
    },
  })
  add(!isExam && !isOverridden && hasSubject && occurrenceCount > 1, {
    key: "mark-subject",
    label: "Toujours marquer cette matière",
    run: markSubject,
  })

  // Dismissed by the student: restore it.
  add(!isExam && isOverridden, {
    key: "restore",
    label:
      source === "dismissed-subject"
        ? "Marquer cette séance comme examen"
        : "Rétablir le statut d’examen",
    run: () => {
      if (source === "dismissed-subject") {
        actions.markExamByUid(event.uid)
        toast.success("Séance marquée comme examen")
      } else {
        actions.clearExamByUid(event.uid)
        toast.success("Statut d’examen rétabli")
      }
    },
  })
  add(!isExam && isOverridden && source === "dismissed-subject" && hasSubject, {
    key: "restore-subject",
    label: "Rétablir pour toute la matière",
    reset: true,
    run: () => {
      actions.clearExamBySubject(rawTitle, event.uid)
      toast.success("Règle de matière rétablie")
    },
  })

  // Marked by the student for this session.
  add(isExam && source === "manual-occurrence", {
    key: "unmark",
    label: "Retirer des examens",
    run: () => {
      if (resolution.autoDetected) actions.dismissExamByUid(event.uid)
      else actions.clearExamByUid(event.uid)
      toast("Retiré des examens")
    },
  })
  add(isExam && source === "manual-occurrence" && hasSubject, {
    key: "mark-subject-always",
    label: "Toujours pour cette matière",
    run: markSubject,
  })

  // Marked by the student for the whole subject.
  add(isExam && source === "manual-subject", {
    key: "not-this-session",
    label: "Pas un examen (cette séance)",
    run: () => {
      actions.dismissExamByUid(event.uid)
      toast("Retiré des examens pour cette séance")
    },
  })
  add(isExam && source === "manual-subject" && hasSubject, {
    key: "reset-subject",
    label: "Réinitialiser pour toute la matière",
    reset: true,
    run: () => {
      actions.clearExamBySubject(rawTitle, event.uid)
      toast("Règle d’examen réinitialisée pour la matière")
    },
  })

  // Detected automatically.
  add(isExam && !isOverridden, {
    key: "dismiss",
    label:
      occurrenceCount > 1 ? "Pas un examen (cette séance)" : "Pas un examen",
    run: () => dismissAuto("occurrence"),
  })
  add(isExam && !isOverridden && occurrenceCount > 1 && hasSubject, {
    key: "dismiss-subject",
    label: "Jamais un examen pour cette matière",
    reset: true,
    run: () => dismissAuto("subject"),
  })

  return items
}
