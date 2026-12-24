import Box from "@mui/material/Box"
import ToggleButton from "@mui/material/ToggleButton"
import ToggleButtonGroup from "@mui/material/ToggleButtonGroup"
import Typography from "@mui/material/Typography"
import { useTranslation } from "react-i18next"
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
      <ToggleButtonGroup
        exclusive
        fullWidth
        size="small"
        aria-label={t("subjects.editor.examRuleLabel")}
        value={value}
        onChange={(_event, rule: SubjectExamOverride | null) => {
          if (rule) onChange(rule)
        }}
      >
        <ToggleButton value="auto">
          {t("subjects.editor.examAuto")}
        </ToggleButton>
        <ToggleButton value="forced">
          {t("subjects.editor.examForced")}
        </ToggleButton>
        <ToggleButton value="dismissed">
          {t("subjects.editor.examDismissed")}
        </ToggleButton>
      </ToggleButtonGroup>
    </Box>
  )
}
