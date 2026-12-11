import PowerRounded from "@mui/icons-material/PowerRounded"
import SettingsSuggestRounded from "@mui/icons-material/SettingsSuggestRounded"
import SyncRounded from "@mui/icons-material/SyncRounded"
import Box from "@mui/material/Box"
import Container from "@mui/material/Container"
import Grid from "@mui/material/Grid"
import { PageHeader } from "@/design/components"
import { Feature } from "@/modules/shared/components/ui/Feature"

export function AboutProcessUI() {
  return (
    <Box component="section" sx={{ py: { xs: 16, md: 24 } }}>
      <Container maxWidth="lg">
        <Box sx={{ mb: { xs: 10, md: 14 } }}>
          <PageHeader
            size="h2"
            titleComponent="h2"
            align="center"
            title="Fonctionnement"
          />
        </Box>
        <Grid container spacing={{ xs: 10, md: 12 }}>
          <Grid size={{ xs: 12, md: 4 }}>
            <Feature icon={<PowerRounded />} title="Connexion directe">
              Nous nous connectons directement au calendrier de votre
              établissement, afin de récupérer et d&apos;afficher la dernière
              version de votre emploi du temps.
            </Feature>
          </Grid>
          <Grid size={{ xs: 12, md: 4 }}>
            <Feature
              icon={<SettingsSuggestRounded />}
              title="Traitement et affichage"
            >
              Nous traitons les données de votre établissement afin de proposer
              un emploi du temps clair et compréhensible.
            </Feature>
          </Grid>
          <Grid size={{ xs: 12, md: 4 }}>
            <Feature icon={<SyncRounded />} title="Synchronisation permanente">
              Grâce à notre connexion, nous récupérons en temps réel les
              dernières modifications de votre emploi du temps.
            </Feature>
          </Grid>
        </Grid>
      </Container>
    </Box>
  )
}
