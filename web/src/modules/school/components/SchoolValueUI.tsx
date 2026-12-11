import EditCalendarRounded from "@mui/icons-material/EditCalendarRounded"
import LayersRounded from "@mui/icons-material/LayersRounded"
import ScheduleRounded from "@mui/icons-material/ScheduleRounded"
import SyncRounded from "@mui/icons-material/SyncRounded"
import Box from "@mui/material/Box"
import Grid from "@mui/material/Grid"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import appMockup from "@/modules/home/assets/mockup.png"
import { formatUniversityName } from "@/modules/school/business/school"
import {
  IconTile,
  PageSection,
} from "@/modules/shared/components/ui/PageSection"

const benefits = [
  {
    icon: <ScheduleRounded />,
    title: "Une expérience claire",
    description:
      "Votre emploi du temps présenté dans une interface simple et agréable à utiliser.",
  },
  {
    icon: <SyncRounded />,
    title: "Toujours à jour",
    description:
      "Vos cours, TD et TP sont automatiquement synchronisés, même en cas de changement.",
  },
  {
    icon: <EditCalendarRounded />,
    title: "Ajoutez vos événements personnels",
    description:
      "Complétez votre emploi du temps avec vos propres rendez-vous et activités.",
  },
  {
    icon: <LayersRounded />,
    title: "Calendriers multiples",
    description:
      "Importez plusieurs groupes ou filières et gérez-les facilement au même endroit.",
  },
]

type SchoolValueUIProps = {
  universityName: string
}

export function SchoolValueUI({ universityName }: SchoolValueUIProps) {
  const name = formatUniversityName(universityName)
  return (
    <PageSection
      tone="sunken"
      header={{
        title: `Utiliser TimeCalendar à ${name}`,
        description: `Avec TimeCalendar, votre emploi du temps à ${name} est toujours accessible et à jour. Vos cours, TD et CM apparaissent automatiquement sur votre smartphone, même en cas de changement.`,
      }}
    >
      <Grid container spacing={12} sx={{ alignItems: "center" }}>
        <Grid size={{ xs: 12, lg: 7 }}>
          <Stack spacing={8}>
            {benefits.map((benefit) => (
              <Stack key={benefit.title} direction="row" spacing={5}>
                <IconTile size={52} tone="solid">
                  {benefit.icon}
                </IconTile>
                <Stack spacing={1.5}>
                  <Typography variant="h3" component="h3">
                    {benefit.title}
                  </Typography>
                  <Typography sx={{ color: "text.secondary" }}>
                    {benefit.description}
                  </Typography>
                </Stack>
              </Stack>
            ))}
          </Stack>
        </Grid>
        <Grid size={{ xs: 12, lg: 5 }}>
          <Box
            component="img"
            src={appMockup}
            alt="App mockup"
            width={918}
            height={1767}
            loading="lazy"
            sx={{
              display: "block",
              width: "100%",
              maxWidth: 320,
              height: "auto",
              mx: "auto",
            }}
          />
        </Grid>
      </Grid>
    </PageSection>
  )
}
