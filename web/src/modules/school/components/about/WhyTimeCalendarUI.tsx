import Grid from "@mui/material/Grid"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { StatusBadge } from "@timecalendar/design/components"
import { useTranslation } from "react-i18next"

const HIGHLIGHTS = ["free", "noAccount", "adFree", "platforms"] as const

/** Why students of this school use TimeCalendar. */
export function WhyTimeCalendarUI({ schoolName }: { schoolName: string }) {
  const { t } = useTranslation("school")
  return (
    <Grid size={{ xs: 12, md: 6 }}>
      <Stack spacing={5}>
        <Typography variant="h3" component="h3">
          {t("about.why.title")}
        </Typography>
        <Typography sx={{ color: "text.secondary" }}>
          {t("about.why.description", { school: schoolName })}
        </Typography>
        <Stack direction="row" spacing={2} useFlexGap sx={{ flexWrap: "wrap" }}>
          {HIGHLIGHTS.map((key) => (
            <StatusBadge
              key={key}
              tone="neutral"
              size="medium"
              label={t(`about.why.highlights.${key}`)}
            />
          ))}
        </Stack>
      </Stack>
    </Grid>
  )
}
