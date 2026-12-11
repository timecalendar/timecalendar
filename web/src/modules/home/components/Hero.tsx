import Box from "@mui/material/Box"
import Container from "@mui/material/Container"
import Grid from "@mui/material/Grid"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { AppCTAs } from "@/modules/home/components/AppCTAs"
import homeImg from "@/modules/home/assets/home.png"
import { ButtonLink } from "@/modules/shared/components/RouterLink"

export function Hero() {
  return (
    <Box
      component="section"
      sx={{
        position: "relative",
        overflow: "hidden",
        pt: { xs: 8, md: 14 },
        pb: { xs: 12, md: 20 },
      }}
    >
      <Container maxWidth="lg">
        <Grid
          container
          spacing={{ xs: 10, md: 12 }}
          sx={{ alignItems: "center" }}
        >
          <Grid size={{ xs: 12, md: 6 }}>
            <Stack spacing={6} sx={{ maxWidth: 560 }}>
              <Typography
                variant="display"
                component="h1"
                sx={{ fontSize: { xs: "2.5rem", md: "3.5rem" } }}
              >
                Consultez votre emploi du temps{" "}
                <Box component="span" sx={{ color: "accent.fg" }}>
                  universitaire
                </Box>
              </Typography>
              <Typography
                sx={{ color: "text.secondary", fontSize: { md: "1.125rem" } }}
              >
                Consultez votre emploi du temps et recevez des notifications
                lors de modifications de cours grâce à votre nouvel assistant.
              </Typography>
              <Stack
                direction={{ xs: "column", sm: "row" }}
                spacing={3}
                sx={{ alignItems: { xs: "stretch", sm: "center" } }}
              >
                <ButtonLink to="/app" size="large" forward>
                  Ouvrir le calendrier
                </ButtonLink>
                <ButtonLink to="/ecoles" size="large" variant="soft">
                  Établissements
                </ButtonLink>
              </Stack>
              <Stack
                direction="row"
                spacing={2}
                useFlexGap
                sx={{ flexWrap: "wrap" }}
              >
                <AppCTAs />
              </Stack>
            </Stack>
          </Grid>
          <Grid size={{ xs: 12, md: 6 }}>
            <Box
              sx={(theme) => {
                const { palette } = theme.vars ?? theme
                return {
                  position: "relative",
                  borderRadius: `${theme.design.radius.xl * 1.5}px`,
                  p: { xs: 6, md: 10 },
                  background: `linear-gradient(145deg, ${palette.accent.brand} 0%, ${palette.accent.active} 100%)`,
                  boxShadow: palette.elevation.lg,
                  "&::after": {
                    content: '""',
                    position: "absolute",
                    inset: 0,
                    borderRadius: "inherit",
                    background:
                      "radial-gradient(120% 80% at 100% 0%, rgba(255,255,255,0.22), transparent 60%)",
                    pointerEvents: "none",
                  },
                }
              }}
            >
              <Box
                component="img"
                src={homeImg}
                alt=""
                width={2433}
                height={1671}
                sx={{
                  position: "relative",
                  zIndex: 1,
                  display: "block",
                  width: "100%",
                  height: "auto",
                  maxWidth: { xs: 360, md: "none" },
                  mx: "auto",
                }}
              />
            </Box>
          </Grid>
        </Grid>
      </Container>
    </Box>
  )
}
