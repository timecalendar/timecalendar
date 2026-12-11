import MenuBookRounded from "@mui/icons-material/MenuBookRounded"
import SchoolRounded from "@mui/icons-material/SchoolRounded"
import Box from "@mui/material/Box"
import Grid from "@mui/material/Grid"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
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
  const formations = profile.formations
  if (formations.length === 0) return null

  return (
    <PageSection
      tone="sunken"
      icon={<SchoolRounded />}
      header={{
        title: `Emploi du temps par formation à ${formatUniversityName(name)}`,
        description:
          "Quelle que soit votre formation, TimeCalendar vous aide à consulter vos cours facilement.",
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
                  Emploi du temps {formation} – {name}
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
          label="+ de nombreuses autres formations disponibles"
        />
      </Box>

      <SurfaceCard padding="lg" sx={{ mt: 12 }}>
        <Typography
          variant="h3"
          component="h3"
          sx={{ textAlign: "center", mb: 8 }}
        >
          Toutes vos formations {name} dans TimeCalendar
        </Typography>
        <Grid container spacing={8}>
          <Grid size={{ xs: 12, md: 6 }}>
            <Typography variant="title" component="h4" sx={{ mb: 2 }}>
              Formations initiales
            </Typography>
            <Typography variant="body2" sx={{ color: "text.secondary" }}>
              Retrouvez tous vos cours de première année à la dernière année
              avec les horaires exacts, les salles et les changements en temps
              réel. Accessible pour tous types de cursus et spécialisations.
            </Typography>
          </Grid>
          <Grid size={{ xs: 12, md: 6 }}>
            <Typography variant="title" component="h4" sx={{ mb: 2 }}>
              Formations spécialisées et avancées
            </Typography>
            <Typography variant="body2" sx={{ color: "text.secondary" }}>
              Accédez à vos emplois du temps spécialisés, avec les séminaires,
              les soutenances, les stages et tous les événements académiques
              importants. Adapté à votre parcours d&apos;études.
            </Typography>
          </Grid>
        </Grid>
      </SurfaceCard>
    </PageSection>
  )
}
