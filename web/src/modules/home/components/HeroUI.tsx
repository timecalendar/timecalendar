import Box from "@mui/material/Box"
import Container from "@mui/material/Container"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { keyframes } from "@mui/material/styles"
import { useTranslation } from "react-i18next"
import { ButtonLink, TextLink } from "@/components/RouterLink"
import enCalendarShot from "@/modules/home/assets/screenshots/en-calendar.png"
import enHomeShot from "@/modules/home/assets/screenshots/en-home.png"
import frCalendarShot from "@/modules/home/assets/screenshots/fr-calendar.png"
import frHomeDarkShot from "@/modules/home/assets/screenshots/fr-home-dark.png"
import frHomeShot from "@/modules/home/assets/screenshots/fr-home.png"
import { AppCTAs } from "@/modules/home/components/AppCTAs"
import { ScreenshotCrop } from "@/modules/home/components/ScreenshotCrop"

const EASE = "cubic-bezier(0.2, 0.7, 0.2, 1)"

const settle = (rotate: string) => keyframes`
  from { opacity: 0; transform: translateY(28px) rotate(0deg); }
  to { opacity: 1; transform: translateY(0) rotate(${rotate}); }
`

const settleSx = (rotate: string, delay: number) => ({
  transform: `rotate(${rotate})`,
  animation: `${settle(rotate)} 780ms ${EASE} ${delay}ms backwards`,
  "@media (prefers-reduced-motion: reduce)": { animation: "none" },
})

export function HeroUI() {
  const { t, i18n } = useTranslation("home")
  const isEn = i18n.resolvedLanguage?.startsWith("en") ?? false
  const calendarSrc = isEn ? enCalendarShot : frCalendarShot
  const homeSrc = isEn ? enHomeShot : frHomeShot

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
          <Box
            sx={{
              position: "relative",
              width: "100%",
              maxWidth: 500,
              mx: "auto",
              aspectRatio: "1 / 1.05",
            }}
          >
            <Box
              aria-hidden
              sx={(theme) => ({
                position: "absolute",
                inset: "6% 0 4% 12%",
                borderRadius: "34px",
                backgroundColor: "#F0365A",
                ...theme.applyStyles("dark", {
                  backgroundColor: "#B81D3E",
                }),
                ...settleSx("-3deg", 0),
              })}
            />
            <ScreenshotCrop
              eager
              src={calendarSrc}
              alt={t("hero.calendarAlt")}
              y={290}
              h={1500}
              sx={{
                position: "absolute",
                top: 0,
                right: "4%",
                width: "60%",
                ...settleSx("3.5deg", 100),
              }}
            />
            <ScreenshotCrop
              eager
              src={homeSrc}
              darkSrc={frHomeDarkShot}
              alt={t("hero.homeAlt")}
              x={40}
              y={425}
              w={1000}
              h={690}
              radius={22}
              sx={{
                position: "absolute",
                left: 0,
                bottom: "5%",
                width: "78%",
                ...settleSx("-4deg", 220),
              }}
            />
          </Box>
        </Box>
      </Container>
    </Box>
  )
}
