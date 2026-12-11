import CalendarMonthOutlined from "@mui/icons-material/CalendarMonthOutlined"
import DownloadRounded from "@mui/icons-material/DownloadRounded"
import SearchRounded from "@mui/icons-material/SearchRounded"
import Box from "@mui/material/Box"
import Grid from "@mui/material/Grid"
import MuiLink from "@mui/material/Link"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { SurfaceCard } from "@timecalendar/design/components"
import { Trans, useTranslation } from "react-i18next"
import { DarkCtaBandUI } from "@/components/ui/DarkCtaBandUI"
import { PageSection } from "@/components/ui/PageSection"
import { SectionIconTile } from "@/components/ui/SectionIconTile"
import {
  APP_STORE_URL,
  GOOGLE_PLAY_URL,
} from "@/modules/home/components/AppCTAs"

type SchoolTutorialUIProps = {
  universityName: string
}

const storeLinkSx = {
  color: "text.primary",
  fontWeight: 650,
  textDecoration: "underline",
  textDecorationColor: "accent.brand",
  textDecorationThickness: "2px",
  textUnderlineOffset: "3px",
  "&:hover": { color: "accent.fg" },
} as const

export function SchoolTutorialUI({ universityName }: SchoolTutorialUIProps) {
  const { t, i18n } = useTranslation("school")
  const isEn = i18n.resolvedLanguage?.startsWith("en") ?? false
  const steps = [
    { icon: <DownloadRounded />, key: "download" },
    { icon: <SearchRounded />, key: "select" },
    { icon: <CalendarMonthOutlined />, key: "consult" },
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
        spacing={5}
        component="ol"
        sx={{ listStyle: "none", p: 0, m: 0, mb: { xs: 10, md: 14 } }}
      >
        {steps.map((step, index) => (
          <Grid key={step.key} size={{ xs: 12, md: 4 }} component="li">
            <SurfaceCard padding="lg" sx={{ height: "100%" }}>
              <Stack spacing={4} sx={{ alignItems: "flex-start" }}>
                <Stack
                  direction="row"
                  spacing={2}
                  sx={{ alignItems: "center", width: "100%" }}
                >
                  <SectionIconTile icon={step.icon} />
                  <Box
                    aria-hidden
                    sx={{
                      ml: "auto",
                      width: 28,
                      height: 28,
                      borderRadius: "999px",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      fontSize: "0.8125rem",
                      fontWeight: 800,
                      backgroundColor: "bg.sunken",
                      border: 1,
                      borderColor: "border.default",
                      color: "text.secondary",
                    }}
                  >
                    {index + 1}
                  </Box>
                </Stack>
                <Typography variant="h3" component="h3">
                  {t(`tutorial.steps.${step.key}.title`)}
                </Typography>
                <Typography sx={{ color: "text.secondary", lineHeight: 1.6 }}>
                  {step.key === "download" ? (
                    <Trans
                      t={t}
                      i18nKey="tutorial.steps.download.description"
                      components={{
                        ios: (
                          <MuiLink
                            href={APP_STORE_URL}
                            target="_blank"
                            rel="noopener noreferrer"
                            sx={storeLinkSx}
                          />
                        ),
                        android: (
                          <MuiLink
                            href={GOOGLE_PLAY_URL}
                            target="_blank"
                            rel="noopener noreferrer"
                            sx={storeLinkSx}
                          />
                        ),
                      }}
                    />
                  ) : (
                    t(`tutorial.steps.${step.key}.description`, {
                      school: universityName,
                    })
                  )}
                </Typography>
              </Stack>
            </SurfaceCard>
          </Grid>
        ))}
      </Grid>

      <DarkCtaBandUI
        title={t("tutorial.ctaTitle")}
        subtitle={t("tutorial.ctaDescription")}
        buttonLabel={t("cta.openWeb")}
        buttonTo="/app"
        lang={isEn ? "en" : "fr"}
        headingComponent="h3"
        asSection={false}
      />
    </PageSection>
  )
}
