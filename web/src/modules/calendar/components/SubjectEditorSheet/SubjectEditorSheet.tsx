import { useTranslation } from "react-i18next"
import { ResponsiveSheet } from "@timecalendar/design/components"
import type { DistinctSubject } from "../../business/subjectOverrides"
import { SubjectEditor } from "./SubjectEditor"

export type SubjectEditorSheetProps = {
  subject: DistinctSubject | null
  open: boolean
  onClose: () => void
}

/**
 * Local-first editor for one course subject (name, OKLCH color swatch, emoji,
 * exam rule, and persistent note), with a live calendar tile preview.
 */
export function SubjectEditorSheet({
  subject,
  open,
  onClose,
}: SubjectEditorSheetProps) {
  const { t } = useTranslation("calendar")
  return (
    <ResponsiveSheet
      open={open && subject !== null}
      onClose={onClose}
      width={480}
      title={t("subjects.editor.title")}
    >
      {subject && (
        <SubjectEditor key={subject.key} subject={subject} onClose={onClose} />
      )}
    </ResponsiveSheet>
  )
}
