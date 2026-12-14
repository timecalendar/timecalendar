import { useTranslation } from "react-i18next"

import { ListRow, ListSection } from "@/design"
import type { EffectiveSubject } from "@/features/subject-customization/data"

import { subjectEditorRoute } from "./routes"

// A synced event's subject note (room codes, office hours, what to bring),
// kept in the body for a quick glance and tappable into the subject editor.
// Customizing the subject itself lives in the `•••` menu, so a subject without
// a note shows nothing here.
export function EventSubjectNoteSection({
  subject,
}: {
  subject: EffectiveSubject
}) {
  const { t } = useTranslation()
  const note = subject.note?.trim()
  if (note === undefined || note.length === 0) return null
  return (
    <ListSection
      title={t("subjects.eventNote.title")}
      testID="event-subject-note-section"
    >
      <ListRow
        testID="event-subject-note-row"
        href={subjectEditorRoute(subject.key)}
        trailing="chevron"
        label={note}
        hint={t("subjects.row.hint")}
      />
    </ListSection>
  )
}
