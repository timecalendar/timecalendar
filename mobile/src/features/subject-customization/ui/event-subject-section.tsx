import { useTranslation } from "react-i18next"

import { ColorDot, ListRow, ListSection } from "@/design"
import {
  type EffectiveSubject,
  subjectDisplayTitle,
} from "@/features/subject-customization/data"
import { ColorDotSize } from "@/theme"

import { subjectEditorRoute } from "./routes"

// The "Subject" card of a synced event's details: the course as the student
// styled it (color, emoji, custom name, the feed code muted, the persistent
// note) and the way into the editor — "Customize this subject" until the course
// has an override. The details screen renders it only for a synced event with
// a title (a personal event is not a feed subject).
export function EventSubjectSection({
  subject,
}: {
  subject: EffectiveSubject
}) {
  const { t } = useTranslation()
  const customized = subject.isCustomized
  const title = subjectDisplayTitle(subject) ?? subject.key
  const renamed = customized && subject.title !== subject.originalTitle
  return (
    <ListSection
      title={t("subjects.eventBar.title")}
      testID="event-subject-section"
    >
      <ListRow
        testID="event-subject-row"
        href={subjectEditorRoute(subject.key)}
        trailing="chevron"
        leading={{
          element: <ColorDot color={subject.color} size="large" />,
          width: ColorDotSize.large,
        }}
        label={customized ? title : t("subjects.eventBar.customize")}
        subtitle={
          !customized || renamed ? subject.originalTitle?.trim() : undefined
        }
        details={
          customized && subject.note !== undefined ? [subject.note] : undefined
        }
        hint={t("subjects.row.hint")}
      />
    </ListSection>
  )
}
