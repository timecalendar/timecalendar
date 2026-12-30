import Box from "@mui/material/Box"
import Container from "@mui/material/Container"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { BrandGlyph } from "@timecalendar/design/components"
import { useTranslation } from "react-i18next"
import { ButtonLink, TextLink } from "@/components/RouterLink"
import enHomeDarkShot from "@/modules/home/assets/screenshots/en-home-dark.webp"
import enHomeShot from "@/modules/home/assets/screenshots/en-home.webp"
import frHomeDarkShot from "@/modules/home/assets/screenshots/fr-home-dark.webp"
import frHomeShot from "@/modules/home/assets/screenshots/fr-home.webp"
import { AppCTAs } from "@/modules/home/components/AppCTAs"
import { ScreenshotCrop } from "@/modules/home/components/ScreenshotCrop"

export function AboutHeroUI() {
  const { t, i18n } = useTranslation("about")
  const isEn = i18n.resolvedLanguage?.startsWith("en") ?? false
  const homeSrc = isEn ? enHomeShot : frHomeShot
  const homeDarkSrc = isEn ? enHomeDarkShot : frHomeDarkShot

  return (
    <Box
      component="section"
      sx={{
        pt: { xs: 7, md: 12 },
        pb: { xs: 10, md: 14 },
      }}
    >
      <Container maxWidth="lg">
        <Box
          sx={{
            display: "grid",
            gridTemplateColumns: { xs: "1fr", md: "1.05fr 0.95fr" },
            gap: { xs: 8, md: 10 },
            alignItems: "center",
          }}
        >
          <Stack spacing={4.5} sx={{ maxWidth: 540 }}>
            <Box sx={{ display: "inline-flex" }}>
              <BrandGlyph size={48} />
            </Box>
            <Stack spacing={3}>
              <Typography
                variant="display"
                component="h1"
                sx={{
                  fontSize: { xs: "2.35rem", sm: "3rem", md: "3.5rem" },
                  lineHeight: 1.04,
                  letterSpacing: "-0.04em",
                }}
              >
                {t("hero.title")}
              </Typography>
              <Typography
                sx={{
                  color: "text.secondary",
                  fontSize: { xs: "1.025rem", md: "1.15rem" },
                  lineHeight: 1.6,
                }}
              >
                {t("hero.subtitle")}
              </Typography>
            </Stack>

            <Stack
              direction="row"
              spacing={2.5}
              useFlexGap
              sx={{ flexWrap: "wrap", alignItems: "center" }}
            >
              <AppCTAs lang={isEn ? "en" : "fr"} />
            </Stack>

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

          {/* Punchy sky-blue visual plate behind real TimeCalendar 4 Home crop */}
          <Box
            sx={(theme) => ({
              borderRadius: "28px",
              backgroundColor: "#8DC8FF",
              px: { xs: 3, sm: 5 },
              py: { xs: 4, sm: 6 },
              ...theme.applyStyles("dark", { backgroundColor: "#162E4A" }),
            })}
          >
            <ScreenshotCrop
              eager
              fetchPriority="high"
              src={homeSrc}
              darkSrc={homeDarkSrc}
              alt={t("hero.visualAlt")}
              x={24}
              y={485}
              w={1158}
              h={975}
              radius={22}
              sx={{ width: "100%", transform: "rotate(-1deg)" }}
            />
          </Box>
        </Box>
      </Container>
    </Box>
  )
}
