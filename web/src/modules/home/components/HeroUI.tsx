import Box from "@mui/material/Box"
import Container from "@mui/material/Container"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { useTranslation } from "react-i18next"
import { ButtonLink, TextLink } from "@/components/RouterLink"
import { AppCTAs } from "@/modules/home/components/AppCTAs"
import { HeroVisualsUI } from "@/modules/home/components/HeroVisualsUI"

export function HeroUI() {
  const { t, i18n } = useTranslation("home")
  const isEn = i18n.resolvedLanguage?.startsWith("en") ?? false

  return (
    <Box
      component="section"
      sx={{
        position: "relative",
        overflow: "clip",
        pt: { xs: 5, md: 10 },
        pb: { xs: 10, md: 16 },
      }}
    >
      <Container maxWidth="lg">
        <Box
          sx={{
            display: "grid",
            gridTemplateColumns: { xs: "1fr", md: "1.08fr 0.92fr" },
            gap: { xs: 10, md: 8 },
            alignItems: "center",
          }}
        >
          <Stack spacing={5} sx={{ maxWidth: 560 }}>
            <Stack spacing={3.5}>
              <Typography
                variant="display"
                component="h1"
                sx={{
                  fontSize: {
                    xs: "2.35rem",
                    sm: "3.1rem",
                    md: "3.5rem",
                    lg: "4rem",
                  },
                  lineHeight: 1.02,
                  letterSpacing: "-0.04em",
                  textWrap: "balance",
                }}
              >
                {t("hero.title")}
              </Typography>
              <Typography
                sx={{
                  color: "text.secondary",
                  fontSize: { xs: "1.025rem", md: "1.15rem" },
                  lineHeight: 1.6,
                  maxWidth: 500,
                }}
              >
                {t("hero.subtitle")}
              </Typography>
            </Stack>

            {/* Mobile downloads first */}
            <Stack
              direction="row"
              spacing={2.5}
              useFlexGap
              sx={{ flexWrap: "wrap", alignItems: "center" }}
            >
              <AppCTAs lang={isEn ? "en" : "fr"} />
            </Stack>

            {/* Web calendar second, school directory quiet secondary */}
            <Stack
              direction={{ xs: "column", sm: "row" }}
              spacing={3}
              sx={{ alignItems: { xs: "flex-start", sm: "center" } }}
            >
              <ButtonLink to="/app" size="large" variant="soft" forward>
                {t("hero.openWeb")}
              </ButtonLink>
              <TextLink
                to="/ecoles"
                sx={{
                  fontSize: "0.9375rem",
                  fontWeight: 600,
                  color: "text.primary",
                  textDecoration: "underline",
                  textDecorationColor: "accent.brand",
                  textDecorationThickness: "2px",
                  textUnderlineOffset: "4px",
                  "&:hover": { color: "accent.fg" },
                }}
              >
                {t("hero.schools")}
              </TextLink>
            </Stack>
          </Stack>

          {/* Two cropped prints of the real app on a punchy crimson-rose sheet */}
          <HeroVisualsUI isEn={isEn} />
        </Box>
      </Container>
    </Box>
  )
}
