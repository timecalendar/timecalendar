import GroupsRounded from "@mui/icons-material/GroupsRounded"
import Grid from "@mui/material/Grid"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { useTranslation } from "react-i18next"
import { SurfaceCard } from "@/design/components"
import { IconTile } from "@/modules/shared/components/ui/PageSection"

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
        <SurfaceCard tone="accent">
          <Stack spacing={3}>
            <Stack direction="row" spacing={3} sx={{ alignItems: "center" }}>
              <IconTile size={36} tone="solid">
                <GroupsRounded />
              </IconTile>
              <Typography
                variant="label"
                component="p"
                sx={{ color: "text.primary" }}
              >
                {t("about.why.adopted")}
              </Typography>
            </Stack>
            <Typography variant="body2" sx={{ color: "text.secondary" }}>
              {t("about.why.designed")}
            </Typography>
          </Stack>
        </SurfaceCard>
      </Stack>
    </Grid>
  )
}
