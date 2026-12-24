import { useState, type ReactElement } from "react"
import { useTranslation } from "react-i18next"
import { useToast } from "@/lib/useToast"
import { asSchoolGives, canCopy } from "../../business/classMarks"
import { subjectKeyOfEvent } from "../../business/longTitles"
import { useSavedMessage } from "../../business/useSavedMessage"
import {
  tieActions,
  type WorkspaceActions,
  workspaceActions,
} from "../../store/calendarStore"
import type { SessionScope } from "../../store/workspaceEdits"
import type { WorkspaceEvent } from "../../types"
import { SessionScopeDialogUI } from "../SessionScopeDialogUI"

export type HideClass = {
  /** Hides the class, or asks first which ones when several have its name. */
  start: () => void
  /** The question, to render next to what starts it. */
  dialog: ReactElement
}

/** Hides a class, or every class with its name, with an undo. */
export function useHideClass(
  event: WorkspaceEvent,
  occurrenceCount: number,
  /** The class is about to leave the screens. */
  onHidden: () => void,
): HideClass {
  const { t } = useTranslation("calendar")
  const toast = useToast()
  const savedMessage = useSavedMessage()
  const [asking, setAsking] = useState<WorkspaceActions | null>(null)
  // A class that cannot be hidden on its own can still be hidden by its name.
  const asksScope =
    subjectKeyOfEvent(event) !== "" &&
    (occurrenceCount > 1 || !canCopy(asSchoolGives(event)))

  const hide = async (scope: SessionScope) => {
    setAsking(null)
    const saved = await (asking ?? workspaceActions).hideClass(event, scope)
    if (!saved) return
    if (!saved.value) {
      toast.error(t("hiddenClasses.notAlone"))
      return
    }
    onHidden()
    toast(
      savedMessage(
        scope === "subject"
          ? t("hiddenClasses.toast.allHidden")
          : t("hiddenClasses.toast.hidden"),
      ),
      {
        action: {
          label: t("hiddenClasses.toast.undo"),
          onClick: () => void saved.undo(),
        },
      },
    )
  }

  return {
    start: () => {
      if (asksScope) setAsking(tieActions())
      else void hide("occurrence")
    },
    dialog: (
      <SessionScopeDialogUI
        open={asking !== null}
        title={t("hiddenClasses.hide")}
        onCancel={() => setAsking(null)}
        onConfirm={(scope) => void hide(scope)}
      />
    ),
  }
}
