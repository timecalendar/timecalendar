import PlaceRounded from "@mui/icons-material/PlaceRounded"
import Grid from "@mui/material/Grid"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { useTranslation } from "react-i18next"
import { SurfaceCard } from "@/design/components"
import { formatUniversityName } from "@/modules/school/business/school"
import type { School } from "@/modules/school/types/school"
import {
  IconTile,
  PageSection,
} from "@/modules/shared/components/ui/PageSection"

type SchoolCampusesUIProps = {
  school: Pick<School, "name" | "profile">
}

export function SchoolCampusesUI({
  school: { profile, name },
}: SchoolCampusesUIProps) {
  const { t, i18n } = useTranslation("school")
  const campuses = profile.campuses
  if (campuses.length === 0) return null

  const university = formatUniversityName(name, i18n.language)
  const count = campuses.length
  return (
    <PageSection
      header={{
        title: t("campuses.title", { count, university }),
        description: profile.campusLocationContext
          ? t("campuses.descriptionInContext", {
              count,
              university,
              area: profile.campusLocationContext,
            })
          : t("campuses.description", { count, university }),
      }}
    >
      <Grid container spacing={5}>
        {campuses.map((campus) => (
          <Grid
            key={`${campus.name}-${campus.location}`}
            size={{ xs: 12, sm: 6, md: 4 }}
          >
            <SurfaceCard>
              <Stack spacing={3}>
                <Stack
                  direction="row"
                  spacing={3}
                  sx={{ alignItems: "center" }}
                >
                  <IconTile size={44}>
                    <PlaceRounded />
                  </IconTile>
                  <Typography variant="title" component="h3">
                    {campus.name}
                  </Typography>
                </Stack>
                <Typography variant="body2" sx={{ color: "text.secondary" }}>
                  {campus.location}
                </Typography>
              </Stack>
            </SurfaceCard>
          </Grid>
        ))}
      </Grid>
    </PageSection>
  )
}
