import Box from "@mui/material/Box"
import Container from "@mui/material/Container"
import MuiLink from "@mui/material/Link"
import Stack from "@mui/material/Stack"
import { useTranslation } from "react-i18next"
import { BrandMark, ThemeModeToggle } from "@timecalendar/design/components"
import { TextLink } from "@/components/RouterLink"

const linkSx = {
  color: "text.secondary",
  fontWeight: 500,
  textDecoration: "none",
  "&:hover": { color: "text.primary", textDecoration: "underline" },
} as const

export function Footer() {
  const { t } = useTranslation()
  return (
    <Box
      component="footer"
      aria-label={t("footer.label")}
      sx={{
        borderTop: 1,
        borderColor: "border.subtle",
        backgroundColor: "bg.sunken",
        py: { xs: 10, md: 12 },
      }}
    >
      <Container maxWidth="lg">
        <Stack
          direction={{ xs: "column", md: "row" }}
          spacing={6}
          sx={{
            justifyContent: "space-between",
            alignItems: { xs: "flex-start", md: "center" },
          }}
        >
          <Stack spacing={2}>
            <BrandMark size="sm" />
            <Stack
              direction="row"
              useFlexGap
              spacing={3}
              sx={{
                flexWrap: "wrap",
                typography: "body2",
                color: "text.secondary",
              }}
            >
              <span>{t("footer.copyright")}</span>
              <MuiLink
                href="https://github.com/timecalendar/timecalendar"
                target="_blank"
                rel="noopener noreferrer"
                aria-label={t("footer.sourceCodeLabel")}
                sx={linkSx}
              >
                {t("footer.sourceCode")}
              </MuiLink>
            </Stack>
          </Stack>

          <Stack
            direction="row"
            spacing={3}
            useFlexGap
            sx={{ alignItems: "center", flexWrap: "wrap" }}
          >
            <Stack
              component="nav"
              aria-label={t("footer.links")}
              direction="row"
              useFlexGap
              spacing={5}
              sx={{ flexWrap: "wrap", typography: "body2" }}
            >
              <MuiLink
                href="https://status.timecalendar.app/"
                target="_blank"
                rel="noopener noreferrer"
                aria-label={t("footer.statusLabel")}
                sx={linkSx}
              >
                {t("footer.status")}
              </MuiLink>
              <TextLink to="/about" sx={linkSx}>
                {t("footer.about")}
              </TextLink>
              <TextLink to="/support" sx={linkSx}>
                {t("footer.support")}
              </TextLink>
              <TextLink to="/privacy-policy" sx={linkSx}>
                {t("footer.privacyPolicy")}
              </TextLink>
            </Stack>
            <ThemeModeToggle />
          </Stack>
        </Stack>
      </Container>
    </Box>
  )
}
