import MenuBookRounded from "@mui/icons-material/MenuBookRounded"
import SchoolRounded from "@mui/icons-material/SchoolRounded"
import Box from "@mui/material/Box"
import Grid from "@mui/material/Grid"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { useTranslation } from "react-i18next"
import { StatusBadge, SurfaceCard } from "@/design/components"
import { formatUniversityName } from "@/modules/school/business/school"
import type { School } from "@/modules/school/types/school"
import {
  IconTile,
  PageSection,
} from "@/modules/shared/components/ui/PageSection"

type SchoolFormationsUIProps = {
  school: Pick<School, "name" | "profile">
}

export function SchoolFormationsUI({
  school: { profile, name },
}: SchoolFormationsUIProps) {
  const { t, i18n } = useTranslation("school")
  const formations = profile.formations
  if (formations.length === 0) return null

  return (
    <PageSection
      tone="sunken"
      icon={<SchoolRounded />}
      header={{
        title: t("formations.title", {
          university: formatUniversityName(name, i18n.language),
        }),
        description: t("formations.description"),
      }}
    >
      <Grid container spacing={5}>
        {formations.map((formation) => (
          <Grid key={formation} size={{ xs: 12, sm: 6, md: 4 }}>
            <SurfaceCard>
              <Stack spacing={3}>
                <Stack
                  direction="row"
                  spacing={3}
                  sx={{ alignItems: "center" }}
                >
                  <IconTile size={44} tone="neutral">
                    <MenuBookRounded />
                  </IconTile>
                  <Typography variant="title" component="h3">
                    {formation}
                  </Typography>
                </Stack>
                <Typography variant="body2" sx={{ color: "text.secondary" }}>
                  {t("formations.card", { formation, school: name })}
                </Typography>
              </Stack>
            </SurfaceCard>
          </Grid>
        ))}
      </Grid>

      <Box sx={{ display: "flex", justifyContent: "center", mt: 10 }}>
        <StatusBadge
          tone="accent"
          size="medium"
          icon={<SchoolRounded />}
          label={t("formations.more")}
        />
      </Box>

      <SurfaceCard padding="lg" sx={{ mt: 12 }}>
        <Typography
          variant="h3"
          component="h3"
          sx={{ textAlign: "center", mb: 8 }}
        >
          {t("formations.allTitle", { school: name })}
        </Typography>
        <Grid container spacing={8}>
          <Grid size={{ xs: 12, md: 6 }}>
            <Typography variant="title" component="h4" sx={{ mb: 2 }}>
              {t("formations.initial.title")}
            </Typography>
            <Typography variant="body2" sx={{ color: "text.secondary" }}>
              {t("formations.initial.description")}
            </Typography>
          </Grid>
          <Grid size={{ xs: 12, md: 6 }}>
            <Typography variant="title" component="h4" sx={{ mb: 2 }}>
              {t("formations.advanced.title")}
            </Typography>
            <Typography variant="body2" sx={{ color: "text.secondary" }}>
              {t("formations.advanced.description")}
            </Typography>
          </Grid>
        </Grid>
      </SurfaceCard>
    </PageSection>
  )
}
