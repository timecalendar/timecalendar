import Box from "@mui/material/Box"
import ToggleButton from "@mui/material/ToggleButton"
import ToggleButtonGroup from "@mui/material/ToggleButtonGroup"
import Typography from "@mui/material/Typography"
import type { SubjectExamRule } from "../../business/subjectOverrides"

/** Auto, always or never an exam, for every session of the subject. */
export function SubjectExamRuleUI({
  value,
  onChange,
}: {
  value: SubjectExamRule
  onChange: (rule: SubjectExamRule) => void
}) {
  return (
    <Box>
      <Typography
        variant="label"
        component="p"
        sx={{ mb: 1.5, color: "text.secondary" }}
      >
        Examens (toutes les séances de cette matière)
      </Typography>
      <ToggleButtonGroup
        exclusive
        fullWidth
        size="small"
        aria-label="Règle d’examen pour cette matière"
        value={value}
        onChange={(_event, rule: SubjectExamRule | null) => {
          if (rule) onChange(rule)
        }}
      >
        <ToggleButton value="auto">Auto</ToggleButton>
        <ToggleButton value="forced">Toujours examen</ToggleButton>
        <ToggleButton value="dismissed">Jamais examen</ToggleButton>
      </ToggleButtonGroup>
    </Box>
  )
}
