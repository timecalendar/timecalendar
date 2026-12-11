import EmojiEventsRounded from "@mui/icons-material/EmojiEventsRounded"
import GroupsRounded from "@mui/icons-material/GroupsRounded"
import PlaceRounded from "@mui/icons-material/PlaceRounded"
import Box from "@mui/material/Box"
import Grid from "@mui/material/Grid"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import type { SchoolForSeo } from "@timecalendar/api-client"
import type { ReactNode } from "react"
import { StatusBadge, SurfaceCard } from "@/design/components"
import { formatUniversityName } from "@/modules/school/helpers/school"
import {
  IconTile,
  PageSection,
} from "@/modules/shared/components/ui/PageSection"

type SchoolAboutProps = {
  school: SchoolForSeo
}

type Stat = {
  icon: ReactNode
  value: string
  label: string
}

export function SchoolAbout({ school: { profile, name } }: SchoolAboutProps) {
  const displayName = formatUniversityName(name)
  const stats: Stat[] = [
    ...(profile?.studentCount
      ? [
          {
            icon: <GroupsRounded />,
            value: `${Intl.NumberFormat("fr-FR").format(profile.studentCount)}+`,
            label: "Étudiants",
          },
        ]
      : []),
    ...(profile?.campuses && profile.campuses.length > 0
      ? [
          {
            icon: <PlaceRounded />,
            value: String(profile.campuses.length),
            label: "Campus",
          },
        ]
      : []),
    { icon: <EmojiEventsRounded />, value: "Excellence", label: "Académique" },
  ]

  return (
    <PageSection
      header={{
        title: `À propos de ${displayName}`,
        description: profile?.description?.replace(
          "{universityName}",
          displayName,
        ),
      }}
    >
      {stats.length > 1 && (
        <Grid container spacing={6} sx={{ mb: 14, justifyContent: "center" }}>
          {stats.map((stat) => (
            <Grid key={stat.label} size={{ xs: 6, md: 4 }}>
              <Stack
                spacing={3}
                sx={{ alignItems: "center", textAlign: "center" }}
              >
                <IconTile size={60} tone="solid">
                  {stat.icon}
                </IconTile>
                <Typography variant="h2" component="p">
                  {stat.value}
                </Typography>
                <Typography variant="body2" sx={{ color: "text.secondary" }}>
                  {stat.label}
                </Typography>
              </Stack>
            </Grid>
          ))}
        </Grid>
      )}

      {profile?.domains && profile.domains.length > 0 && (
        <SurfaceCard padding="lg" sx={{ mb: 14 }}>
          <Typography
            variant="h3"
            component="h3"
            sx={{ textAlign: "center", mb: 8 }}
          >
            Domaines d&apos;excellence
          </Typography>
          <Box
            sx={{
              display: "grid",
              gap: 4,
              gridTemplateColumns: {
                xs: "repeat(2, 1fr)",
                md: "repeat(3, 1fr)",
                lg: "repeat(5, 1fr)",
              },
            }}
          >
            {profile.domains.map((domain) => (
              <SurfaceCard key={domain} tone="sunken" padding="md">
                <Stack
                  spacing={2}
                  sx={{ alignItems: "center", textAlign: "center" }}
                >
                  <Box aria-hidden sx={{ fontSize: "1.5rem" }}>
                    📚
                  </Box>
                  <Typography variant="label" component="p">
                    {domain}
                  </Typography>
                </Stack>
              </SurfaceCard>
            ))}
          </Box>
        </SurfaceCard>
      )}

      <Grid container spacing={12}>
        {profile?.excellenceTitle && profile.excellenceDescription && (
          <Grid size={{ xs: 12, md: 6 }}>
            <Stack spacing={5}>
              <Typography variant="h3" component="h3">
                {profile.excellenceTitle}
              </Typography>
              <Typography sx={{ color: "text.secondary" }}>
                {profile.excellenceDescription.replace(
                  "{universityName}",
                  displayName,
                )}
              </Typography>
              <Stack
                direction="row"
                spacing={2}
                useFlexGap
                sx={{ flexWrap: "wrap" }}
              >
                {profile.tags?.map((tag) => (
                  <StatusBadge
                    key={tag}
                    tone="accent"
                    size="medium"
                    label={tag}
                  />
                ))}
              </Stack>
            </Stack>
          </Grid>
        )}

        <Grid size={{ xs: 12, md: 6 }}>
          <Stack spacing={5}>
            <Typography variant="h3" component="h3">
              Pourquoi choisir TimeCalendar ?
            </Typography>
            <Typography sx={{ color: "text.secondary" }}>
              Les emplois du temps universitaires peuvent vite devenir
              difficiles à suivre. TimeCalendar rassemble vos cours de l&apos;
              {name} dans une interface claire et moderne, pour que vous ayez
              toujours l&apos;information qu&apos;il vous faut, au bon moment.
            </Typography>
            <SurfaceCard tone="accent">
              <Stack spacing={3}>
                <Stack
                  direction="row"
                  spacing={3}
                  sx={{ alignItems: "center" }}
                >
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
      </Grid>
    </PageSection>
  )
}
