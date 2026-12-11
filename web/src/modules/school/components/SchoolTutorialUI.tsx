import CalendarMonthRounded from "@mui/icons-material/CalendarMonthRounded"
import CheckCircleRounded from "@mui/icons-material/CheckCircleRounded"
import DownloadRounded from "@mui/icons-material/DownloadRounded"
import SearchRounded from "@mui/icons-material/SearchRounded"
import Box from "@mui/material/Box"
import Grid from "@mui/material/Grid"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { useTranslation } from "react-i18next"
import { SurfaceCard } from "@/design/components"
import { AppCTAs } from "@/modules/home/components/AppCTAs"
import {
  IconTile,
  PageSection,
} from "@/modules/shared/components/ui/PageSection"

type SchoolTutorialUIProps = {
  universityName: string
}

export function SchoolTutorialUI({ universityName }: SchoolTutorialUIProps) {
  const { t } = useTranslation("school")
  const steps = [
    { icon: <DownloadRounded />, key: "download" },
    { icon: <SearchRounded />, key: "select" },
    { icon: <CalendarMonthRounded />, key: "consult" },
  ] as const

  return (
    <PageSection
      header={{
        title: t("tutorial.title"),
        description: t("tutorial.description"),
      }}
    >
      <Grid
        container
        spacing={6}
        component="ol"
        sx={{ listStyle: "none", p: 0, m: 0, mb: { xs: 14, md: 20 } }}
      >
        {steps.map((step, index) => (
          <Grid key={step.key} size={{ xs: 12, md: 4 }} component="li">
            <SurfaceCard padding="lg">
              <Stack
                spacing={5}
                sx={{ alignItems: "center", textAlign: "center" }}
              >
                <Box sx={{ position: "relative" }}>
                  <IconTile size={72} tone="solid">
                    {step.icon}
                  </IconTile>
                  <Box
                    aria-hidden
                    sx={{
                      position: "absolute",
                      top: -8,
                      right: -8,
                      width: 30,
                      height: 30,
                      borderRadius: "50%",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      fontSize: "0.8125rem",
                      fontWeight: 800,
                      backgroundColor: "bg.surface",
                      border: 2,
                      borderColor: "border.default",
                      color: "text.primary",
                    }}
                  >
                    {index + 1}
                  </Box>
                </Box>
                <Typography variant="h3" component="h3">
                  {t(`tutorial.steps.${step.key}.title`)}
                </Typography>
                <Typography sx={{ color: "text.secondary" }}>
                  {t(`tutorial.steps.${step.key}.description`, {
                    school: universityName,
                  })}
                </Typography>
              </Stack>
            </SurfaceCard>
          </Grid>
        ))}
      </Grid>

      <SurfaceCard tone="accent" padding="lg">
        <Stack spacing={5} sx={{ alignItems: "center", textAlign: "center" }}>
          <CheckCircleRounded
            aria-hidden
            sx={{ fontSize: 56, color: "feedback.success.fg" }}
          />
          <Typography variant="h2" component="h3">
            {t("tutorial.ctaTitle")}
          </Typography>
          <Typography
            sx={{
              color: "text.secondary",
              maxWidth: 640,
              fontSize: "1.125rem",
            }}
          >
            {t("tutorial.ctaDescription")}
          </Typography>
          <Stack
            direction="row"
            spacing={2}
            useFlexGap
            sx={{ flexWrap: "wrap", justifyContent: "center" }}
          >
            <AppCTAs />
          </Stack>
        </Stack>
      </SurfaceCard>
    </PageSection>
  )
}
