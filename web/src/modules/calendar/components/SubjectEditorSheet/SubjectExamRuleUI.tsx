import Box from "@mui/material/Box"
import Typography from "@mui/material/Typography"
import { useTranslation } from "react-i18next"
import { SegmentedControl } from "@timecalendar/design/components"
import type { SubjectExamOverride } from "@timecalendar/client-core/exams"

/** Auto, always or never an exam, for every session of the subject. */
export function SubjectExamRuleUI({
  value,
  onChange,
}: {
  value: SubjectExamOverride
  onChange: (rule: SubjectExamOverride) => void
}) {
  const { t } = useTranslation("calendar")
  return (
    <Box>
      <Typography
        variant="label"
        component="p"
        sx={{ mb: 1.5, color: "text.secondary" }}
      >
        {t("subjects.editor.examRule")}
      </Typography>
      <SegmentedControl
        variant="field"
        label={t("subjects.editor.examRuleLabel")}
        value={value}
        onChange={onChange}
        options={[
          { value: "auto", label: t("subjects.editor.examAuto") },
          { value: "forced", label: t("subjects.editor.examForced") },
          { value: "dismissed", label: t("subjects.editor.examDismissed") },
        ]}
      />
    </Box>
  )
}
