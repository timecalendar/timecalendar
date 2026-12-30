import { lazy, Suspense, useState } from "react"
import { useTranslation } from "react-i18next"
import { normalizeHexColor } from "@timecalendar/client-core/subjects"
import { useToast } from "@/lib/useToast"
import {
  SUBJECT_PALETTE,
  type DistinctSubject,
} from "../../business/subjectOverrides"
import { useSavedMessage } from "../../business/useSavedMessage"
import { workspaceActions } from "../../store/calendarStore"
import type { SubjectChanges } from "../../store/workspaceEdits"
import type { SubjectEditorValues } from "./SubjectEditorForm"

const SubjectEditorForm = lazy(() =>
  import("./SubjectEditorForm").then((m) => ({
    default: m.SubjectEditorForm,
  })),
)

/**
 * What the student changed in the form. The other fields are left out, so an
 * edit made in another tab meanwhile stays.
 */
const changesOf = (
  shown: SubjectEditorValues,
  values: SubjectEditorValues,
  feedColor: string,
): SubjectChanges => ({
  ...(values.customTitle !== shown.customTitle
    ? { customTitle: values.customTitle }
    : {}),
  ...(values.color !== shown.color
    ? { customColor: values.color === feedColor ? undefined : values.color }
    : {}),
  ...(values.emoji !== shown.emoji ? { emoji: values.emoji } : {}),
  ...(values.note !== shown.note ? { note: values.note } : {}),
  ...(values.examRule !== shown.examRule ? { examRule: values.examRule } : {}),
})

/** Saves or resets one subject's local rule. */
export function SubjectEditor({
  subject,
  onClose,
  answersBar,
}: {
  subject: DistinctSubject
  onClose: () => void
  /** The bar of the sheet, where its buttons stay in view. */
  answersBar: HTMLElement | null
}) {
  const { t } = useTranslation("calendar")
  const toast = useToast()
  const savedMessage = useSavedMessage()
  const feedColor =
    normalizeHexColor(subject.feedColor) ?? SUBJECT_PALETTE[4].hex

  // As they were when the form opened: another tab can change the subject.
  const [shown] = useState<SubjectEditorValues>(() => ({
    customTitle: subject.rule?.customTitle ?? "",
    color: normalizeHexColor(subject.effectiveColor) ?? feedColor,
    emoji: subject.rule?.emoji ?? "",
    note: subject.rule?.note ?? "",
    examRule: subject.examRule,
  }))

  const save = async (values: SubjectEditorValues) => {
    const saved = await workspaceActions.saveSubject({
      key: subject.key,
      rawTitle: subject.rawTitle,
      ...changesOf(shown, values, feedColor),
    })
    if (!saved) return
    toast.success(savedMessage(t("subjects.editor.saved")))
    onClose()
  }

  const reset = async () => {
    const saved = await workspaceActions.resetSubject(subject.key)
    if (!saved) return
    toast(savedMessage(t("subjects.editor.reset")), {
      action: {
        label: t("subjects.editor.undo"),
        onClick: () => void saved.undo(),
      },
    })
    onClose()
  }

  return (
    <Suspense fallback={null}>
      <SubjectEditorForm
        subject={subject}
        feedColor={feedColor}
        defaultValues={shown}
        onSubmit={(values) => void save(values)}
        onReset={subject.isCustomized ? () => void reset() : undefined}
        onCancel={onClose}
        answersBar={answersBar}
      />
    </Suspense>
  )
}
