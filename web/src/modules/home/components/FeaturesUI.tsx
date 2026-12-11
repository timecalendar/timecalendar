import CalendarMonthRounded from "@mui/icons-material/CalendarMonthRounded"
import NotificationsActiveRounded from "@mui/icons-material/NotificationsActiveRounded"
import PhoneIphoneRounded from "@mui/icons-material/PhoneIphoneRounded"
import Box from "@mui/material/Box"
import Container from "@mui/material/Container"
import Grid from "@mui/material/Grid"
import MuiLink from "@mui/material/Link"
import { visuallyHidden } from "@mui/utils"
import { useId } from "react"
import {
  APP_STORE_URL,
  GOOGLE_PLAY_URL,
} from "@/modules/home/components/AppCTAs"
import { Feature } from "@/modules/shared/components/ui/Feature"

export function FeaturesUI() {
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
          Fonctionnalités de TimeCalendar
        </Box>
        <Grid container spacing={{ xs: 10, md: 12 }}>
          <Grid size={{ xs: 12, md: 4 }}>
            <Feature
              icon={<CalendarMonthRounded />}
              title="Consultez votre emploi du temps"
            >
              Accédez facilement à votre emploi du temps universitaire. Nous
              récupérons votre calendrier directement auprès de votre
              établissement.
            </Feature>
          </Grid>
          <Grid size={{ xs: 12, md: 4 }}>
            <Feature
              icon={<NotificationsActiveRounded />}
              title="Recevez des notifications"
            >
              Pour ne plus rater de changements, soyez notifié lors d&apos;un
              ajout, d&apos;une modification ou d&apos;une suppression de cours.
            </Feature>
          </Grid>
          <Grid size={{ xs: 12, md: 4 }}>
            <Feature
              icon={<PhoneIphoneRounded />}
              title="Disponible sur smartphone"
            >
              TimeCalendar est aussi disponible sur{" "}
              <MuiLink
                href={GOOGLE_PLAY_URL}
                target="_blank"
                rel="noopener noreferrer"
              >
                Android
              </MuiLink>{" "}
              et{" "}
              <MuiLink
                href={APP_STORE_URL}
                target="_blank"
                rel="noopener noreferrer"
              >
                iOS
              </MuiLink>{" "}
              ! Consultez à tout moment votre emploi du temps sur votre
              smartphone.
            </Feature>
          </Grid>
        </Grid>
      </Container>
    </Box>
  )
}
