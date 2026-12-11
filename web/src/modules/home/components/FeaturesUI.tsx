import CalendarMonthRounded from "@mui/icons-material/CalendarMonthRounded"
import NotificationsActiveRounded from "@mui/icons-material/NotificationsActiveRounded"
import PhoneIphoneRounded from "@mui/icons-material/PhoneIphoneRounded"
import Box from "@mui/material/Box"
import Container from "@mui/material/Container"
import Grid from "@mui/material/Grid"
import MuiLink from "@mui/material/Link"
import { visuallyHidden } from "@mui/utils"
import { useId } from "react"
import { Trans, useTranslation } from "react-i18next"
import {
  APP_STORE_URL,
  GOOGLE_PLAY_URL,
} from "@/modules/home/components/AppCTAs"
import { Feature } from "@/modules/shared/components/ui/Feature"

export function FeaturesUI() {
  const { t } = useTranslation("home")
  const id = useId()

  return (
    <Box
      component="section"
      aria-labelledby={id}
      sx={{
        py: { xs: 16, md: 24 },
        backgroundColor: "bg.sunken",
        borderBlock: 1,
        borderColor: "border.subtle",
      }}
    >
      <Container maxWidth="lg">
        <Box component="h2" id={id} sx={visuallyHidden}>
          {t("features.heading")}
        </Box>
        <Grid container spacing={{ xs: 10, md: 12 }}>
          <Grid size={{ xs: 12, md: 4 }}>
            <Feature
              icon={<CalendarMonthRounded />}
              title={t("features.timetable.title")}
            >
              {t("features.timetable.body")}
            </Feature>
          </Grid>
          <Grid size={{ xs: 12, md: 4 }}>
            <Feature
              icon={<NotificationsActiveRounded />}
              title={t("features.notifications.title")}
            >
              {t("features.notifications.body")}
            </Feature>
          </Grid>
          <Grid size={{ xs: 12, md: 4 }}>
            <Feature
              icon={<PhoneIphoneRounded />}
              title={t("features.mobile.title")}
            >
              <Trans
                t={t}
                i18nKey="features.mobile.body"
                components={{
                  android: (
                    <MuiLink
                      href={GOOGLE_PLAY_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                    />
                  ),
                  ios: (
                    <MuiLink
                      href={APP_STORE_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                    />
                  ),
                }}
              />
            </Feature>
          </Grid>
        </Grid>
      </Container>
    </Box>
  )
}
