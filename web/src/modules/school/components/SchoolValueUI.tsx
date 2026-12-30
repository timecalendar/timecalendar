import EditCalendarRounded from "@mui/icons-material/EditCalendarRounded"
import LayersRounded from "@mui/icons-material/LayersRounded"
import ScheduleRounded from "@mui/icons-material/ScheduleRounded"
import SyncRounded from "@mui/icons-material/SyncRounded"
import Box from "@mui/material/Box"
import Grid from "@mui/material/Grid"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { useTranslation } from "react-i18next"
import { PageSection } from "@/components/ui/PageSection"
import enHomeDarkShot from "@/modules/home/assets/screenshots/en-home-dark.webp"
import enHomeShot from "@/modules/home/assets/screenshots/en-home.webp"
import frHomeDarkShot from "@/modules/home/assets/screenshots/fr-home-dark.webp"
import frHomeShot from "@/modules/home/assets/screenshots/fr-home.webp"
import { SectionIconTile } from "@/components/ui/SectionIconTile"
import { PhoneFrame } from "@/modules/home/components/PhoneFrame"
import { formatUniversityName } from "@/modules/school/business/school"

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
  const isEn = i18n.resolvedLanguage?.startsWith("en") ?? false

  return (
    <PageSection
      tone="sunken"
      header={{
        title: t("value.title", { university }),
        description: t("value.description", { university }),
      }}
    >
      <Grid container spacing={{ xs: 8, lg: 10 }} sx={{ alignItems: "center" }}>
        <Grid size={{ xs: 12, lg: 7 }}>
          <Stack spacing={6}>
            {benefits.map((benefit) => (
              <Stack
                key={benefit.key}
                direction="row"
                spacing={4}
                sx={{ alignItems: "flex-start" }}
              >
                <SectionIconTile icon={benefit.icon} />
                <Stack spacing={1.25}>
                  <Typography variant="h3" component="h3">
                    {t(`value.benefits.${benefit.key}.title`)}
                  </Typography>
                  <Typography sx={{ color: "text.secondary", lineHeight: 1.6 }}>
                    {t(`value.benefits.${benefit.key}.description`)}
                  </Typography>
                </Stack>
              </Stack>
            ))}
          </Stack>
        </Grid>

        <Grid size={{ xs: 12, lg: 5 }}>
          <Box
            sx={(theme) => ({
              borderRadius: "28px",
              backgroundColor: "#8DC8FF",
              px: { xs: 4, sm: 6 },
              py: { xs: 5, sm: 6 },
              display: "flex",
              justifyContent: "center",
              ...theme.applyStyles("dark", { backgroundColor: "#162E4A" }),
            })}
          >
            <PhoneFrame
              lightSrc={isEn ? enHomeShot : frHomeShot}
              darkSrc={isEn ? enHomeDarkShot : frHomeDarkShot}
              alt={t("value.mockupAlt")}
              sx={{ width: { xs: "78%", sm: 260 } }}
            />
          </Box>
        </Grid>
      </Grid>
    </PageSection>
  )
}
