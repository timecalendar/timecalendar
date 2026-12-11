import Box from "@mui/material/Box"
import Container from "@mui/material/Container"
import Grid from "@mui/material/Grid"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { useTranslation } from "react-i18next"
import { AppButton, PageHeader } from "@timecalendar/design/components"
import mockupImg from "@/modules/home/assets/mockup.png"

export function AboutBetaUI() {
  const { t } = useTranslation("about")
  return (
    <Box
      component="section"
      sx={{
        py: { xs: 16, md: 24 },
        backgroundColor: "bg.sunken",
        borderTop: 1,
        borderColor: "border.subtle",
      }}
    >
      <Container maxWidth="lg">
        <Box sx={{ mb: { xs: 10, md: 14 } }}>
          <PageHeader
            size="h2"
            titleComponent="h2"
            align="center"
            title={t("beta.title")}
          />
        </Box>
        <Grid container spacing={12} sx={{ alignItems: "center" }}>
          <Grid size={{ xs: 12, md: 6 }}>
            <Stack spacing={5}>
              <Typography variant="h3" component="h3">
                {t("beta.heading")}
              </Typography>
              <Typography sx={{ color: "text.secondary" }}>
                {t("beta.intro")}
              </Typography>
              <Typography sx={{ color: "text.secondary" }}>
                {t("beta.perks")}
              </Typography>
              <Box sx={{ pt: 2 }}>
                <AppButton
                  href="https://forms.gle/bMR4RWsnsTB5nU1z7"
                  size="large"
                  forward
                >
                  {t("beta.signUp")}
                </AppButton>
              </Box>
            </Stack>
          </Grid>
          <Grid size={{ xs: 12, md: 6 }}>
            <Box
              component="img"
              src={mockupImg}
              alt={t("beta.mockupAlt")}
              width={918}
              height={1767}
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
      </Container>
    </Box>
  )
}
