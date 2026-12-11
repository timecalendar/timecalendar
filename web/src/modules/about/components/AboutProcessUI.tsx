import PowerRounded from "@mui/icons-material/PowerRounded"
import SettingsSuggestRounded from "@mui/icons-material/SettingsSuggestRounded"
import SyncRounded from "@mui/icons-material/SyncRounded"
import Box from "@mui/material/Box"
import Container from "@mui/material/Container"
import Grid from "@mui/material/Grid"
import { useTranslation } from "react-i18next"
import { PageHeader } from "@/design/components"
import { Feature } from "@/modules/shared/components/ui/Feature"

export function AboutProcessUI() {
  const { t } = useTranslation("about")
  return (
    <Box component="section" sx={{ py: { xs: 16, md: 24 } }}>
      <Container maxWidth="lg">
        <Box sx={{ mb: { xs: 10, md: 14 } }}>
          <PageHeader
            size="h2"
            titleComponent="h2"
            align="center"
            title={t("process.title")}
          />
        </Box>
        <Grid container spacing={{ xs: 10, md: 12 }}>
          <Grid size={{ xs: 12, md: 4 }}>
            <Feature
              icon={<PowerRounded />}
              title={t("process.connection.title")}
            >
              {t("process.connection.body")}
            </Feature>
          </Grid>
          <Grid size={{ xs: 12, md: 4 }}>
            <Feature
              icon={<SettingsSuggestRounded />}
              title={t("process.processing.title")}
            >
              {t("process.processing.body")}
            </Feature>
          </Grid>
          <Grid size={{ xs: 12, md: 4 }}>
            <Feature icon={<SyncRounded />} title={t("process.sync.title")}>
              {t("process.sync.body")}
            </Feature>
          </Grid>
        </Grid>
      </Container>
    </Box>
  )
}
