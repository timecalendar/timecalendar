import Box from "@mui/material/Box"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { AppButton } from "@/design/components"

export type ExamDismissScopeUIProps = {
  title: string
  count: number
  onOccurrence: () => void
  onSubject: () => void
  onCancel: () => void
}

/** Asks whether to dismiss one session or the whole subject. */
export function ExamDismissScopeUI({
  title,
  count,
  onOccurrence,
  onSubject,
  onCancel,
}: ExamDismissScopeUIProps) {
  return (
    <Box
      role="region"
      aria-label="Portée du retrait d’examen"
      sx={(theme) => {
        const { palette } = theme.vars ?? theme
        return {
          mt: 1.5,
          p: 2,
          borderRadius: `${theme.design.radius.sm}px`,
          border: `1px solid ${palette.border.default}`,
          bgcolor: palette.bg.sunken,
        }
      }}
    >
      <Typography variant="caption" sx={{ fontWeight: 700, display: "block" }}>
        Retirer des examens ?
      </Typography>
      <Typography
        variant="caption"
        sx={{ color: "text.secondary", display: "block", mb: 1.5 }}
      >
        « {title} » apparaît {count} fois.
      </Typography>
      <Stack spacing={1}>
        <AppButton size="small" variant="soft" fullWidth onClick={onOccurrence}>
          Juste cette séance
        </AppButton>
        <AppButton size="small" variant="soft" fullWidth onClick={onSubject}>
          Toutes les séances de cette matière
        </AppButton>
        <AppButton size="small" variant="text" fullWidth onClick={onCancel}>
          Annuler
        </AppButton>
      </Stack>
    </Box>
  )
}
