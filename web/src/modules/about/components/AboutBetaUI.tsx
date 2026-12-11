import Box from "@mui/material/Box"
import Container from "@mui/material/Container"
import Grid from "@mui/material/Grid"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { AppButton, PageHeader } from "@/design/components"
import mockupImg from "@/modules/home/assets/mockup.png"

export function AboutBetaUI() {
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
            title="Bêta fermée"
          />
        </Box>
        <Grid container spacing={12} sx={{ alignItems: "center" }}>
          <Grid size={{ xs: 12, md: 6 }}>
            <Stack spacing={5}>
              <Typography variant="h3" component="h3">
                Nous recherchons des bêta testeurs !
              </Typography>
              <Typography sx={{ color: "text.secondary" }}>
                Pour améliorer la vie universitaire et offrir aux étudiants la
                meilleure expérience utilisateur, nous recherchons des testeurs
                pour la nouvelle version de notre application Android et iOS.
              </Typography>
              <Typography sx={{ color: "text.secondary" }}>
                En tant que testeur de l&apos;application, vous obtiendrez en
                avant-première les nouvelles fonctionnalités. Vous pourrez ainsi
                tester les dernières nouveautés et donner vos retours.
              </Typography>
              <Box sx={{ pt: 2 }}>
                <AppButton
                  href="https://forms.gle/bMR4RWsnsTB5nU1z7"
                  size="large"
                  forward
                >
                  S&apos;inscrire à la bêta fermée
                </AppButton>
              </Box>
            </Stack>
          </Grid>
          <Grid size={{ xs: 12, md: 6 }}>
            <Box
              component="img"
              src={mockupImg}
              alt="Mockup TimeCalendar"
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
