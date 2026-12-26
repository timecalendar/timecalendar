import Box from "@mui/material/Box"
import { useState } from "react"
import { useTranslation } from "react-i18next"
import { ResponsiveSheet } from "@timecalendar/design/components"
import { useAccountScreens } from "@/modules/account/data/accountContext"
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
  const account = useAccountScreens()
  const [answersBar, setAnswersBar] = useState<HTMLElement | null>(null)
  return (
    <ResponsiveSheet
      open={open && subject !== null}
      onClose={onClose}
      width={480}
      title={t("subjects.editor.title")}
      actions={<Box ref={setAnswersBar} sx={{ width: "100%" }} />}
    >
      {account && subject && (
        <account.AccountItemNotice kind="subject" subject={subject.key} />
      )}
      {subject && (
        <SubjectEditor
          key={subject.key}
          subject={subject}
          onClose={onClose}
          answersBar={answersBar}
        />
      )}
    </ResponsiveSheet>
  )
}
