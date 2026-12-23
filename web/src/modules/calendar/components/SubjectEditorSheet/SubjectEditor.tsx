import { useTranslation } from "react-i18next"
import { toast } from "sonner"
import { normalizeHexColor } from "@timecalendar/client-core/subjects"
import {
  SUBJECT_PALETTE,
  type DistinctSubject,
} from "../../business/subjectOverrides"
import {
  useWorkspaceActions,
  useWorkspaceStore,
} from "../../store/calendarStore"
import {
  SubjectEditorForm,
  type SubjectEditorValues,
} from "./SubjectEditorForm"

/** Saves or resets one subject's local rule. */
export function SubjectEditor({
  subject,
  onClose,
}: {
  subject: DistinctSubject
  onClose: () => void
}) {
  const { t } = useTranslation("calendar")
  const actions = useWorkspaceActions()
  const feedColor =
    normalizeHexColor(subject.feedColor) ?? SUBJECT_PALETTE[4].hex

  const save = (values: SubjectEditorValues) => {
    actions.saveSubjectRule({
      key: subject.key,
      rawTitle: subject.rawTitle,
      customTitle: values.customTitle,
      customColor: values.color === feedColor ? undefined : values.color,
      emoji: values.emoji,
      note: values.note,
      examRule: values.examRule,
    })
    toast.success(t("subjects.editor.saved"))
    onClose()
  }

  const reset = () => {
    const { subjects, examOverrides } = useWorkspaceStore.getState()
    actions.resetSubjectRule(subject.key)
    toast(t("subjects.editor.reset"), {
      action: {
        label: t("subjects.editor.undo"),
        onClick: () =>
          actions.restoreSubjectRulesSnapshot({ subjects, examOverrides }),
      },
    })
    onClose()
  }

  return (
    <SubjectEditorForm
      subject={subject}
      feedColor={feedColor}
      defaultValues={{
        customTitle: subject.rule?.customTitle ?? "",
        color: normalizeHexColor(subject.effectiveColor) ?? feedColor,
        emoji: subject.rule?.emoji ?? "",
        note: subject.rule?.note ?? "",
        examRule: subject.examRule,
      }}
      onSubmit={save}
      onReset={subject.isCustomized ? reset : undefined}
      onCancel={onClose}
    />
  )
}
