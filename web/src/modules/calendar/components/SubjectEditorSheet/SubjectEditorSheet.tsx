import { ResponsiveSheet } from "@/design/components"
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
  return (
    <ResponsiveSheet
      open={open && subject !== null}
      onClose={onClose}
      width={480}
      title="Personnaliser la matière"
    >
      {subject && (
        <SubjectEditor key={subject.key} subject={subject} onClose={onClose} />
      )}
    </ResponsiveSheet>
  )
}
