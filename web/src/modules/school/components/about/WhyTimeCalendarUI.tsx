import GroupsRounded from "@mui/icons-material/GroupsRounded"
import Grid from "@mui/material/Grid"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { SurfaceCard } from "@/design/components"
import { IconTile } from "@/modules/shared/components/ui/PageSection"

/** Why students of this school use TimeCalendar. */
export function WhyTimeCalendarUI({ schoolName }: { schoolName: string }) {
  return (
    <Grid size={{ xs: 12, md: 6 }}>
      <Stack spacing={5}>
        <Typography variant="h3" component="h3">
          Pourquoi choisir TimeCalendar ?
        </Typography>
        <Typography sx={{ color: "text.secondary" }}>
          Les emplois du temps universitaires peuvent vite devenir difficiles à
          suivre. TimeCalendar rassemble vos cours de l&apos;
          {schoolName} dans une interface claire et moderne, pour que vous ayez
          toujours l&apos;information qu&apos;il vous faut, au bon moment.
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
                Déjà adopté par des milliers d&apos;étudiants
              </Typography>
            </Stack>
            <Typography variant="body2" sx={{ color: "text.secondary" }}>
              TimeCalendar est conçu pour vous accompagner au quotidien et
              rendre votre emploi du temps plus lisible.
            </Typography>
          </Stack>
        </SurfaceCard>
      </Stack>
    </Grid>
  )
}
