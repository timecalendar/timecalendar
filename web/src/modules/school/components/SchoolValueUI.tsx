import EditCalendarRounded from "@mui/icons-material/EditCalendarRounded"
import LayersRounded from "@mui/icons-material/LayersRounded"
import ScheduleRounded from "@mui/icons-material/ScheduleRounded"
import SyncRounded from "@mui/icons-material/SyncRounded"
import Box from "@mui/material/Box"
import Grid from "@mui/material/Grid"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { useTranslation } from "react-i18next"
import appMockup from "@/modules/home/assets/mockup.png"
import { formatUniversityName } from "@/modules/school/business/school"
import {
  IconTile,
  PageSection,
} from "@/modules/shared/components/ui/PageSection"

const benefits = [
  { icon: <ScheduleRounded />, key: "clear" },
  { icon: <SyncRounded />, key: "upToDate" },
  { icon: <EditCalendarRounded />, key: "personal" },
  { icon: <LayersRounded />, key: "multiple" },
] as const

type SchoolValueUIProps = {
  universityName: string
}

export function SchoolValueUI({ universityName }: SchoolValueUIProps) {
  const { t, i18n } = useTranslation("school")
  const university = formatUniversityName(universityName, i18n.language)
  return (
    <PageSection
      tone="sunken"
      header={{
        title: t("value.title", { university }),
        description: t("value.description", { university }),
      }}
    >
      <Grid container spacing={12} sx={{ alignItems: "center" }}>
        <Grid size={{ xs: 12, lg: 7 }}>
          <Stack spacing={8}>
            {benefits.map((benefit) => (
              <Stack key={benefit.key} direction="row" spacing={5}>
                <IconTile size={52} tone="solid">
                  {benefit.icon}
                </IconTile>
                <Stack spacing={1.5}>
                  <Typography variant="h3" component="h3">
                    {t(`value.benefits.${benefit.key}.title`)}
                  </Typography>
                  <Typography sx={{ color: "text.secondary" }}>
                    {t(`value.benefits.${benefit.key}.description`)}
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
            alt={t("value.mockupAlt")}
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
