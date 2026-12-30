import CodeRounded from "@mui/icons-material/CodeRounded"
import Box from "@mui/material/Box"
import Container from "@mui/material/Container"
import MuiLink from "@mui/material/Link"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { accountTextsArePublic } from "@timecalendar/client-core/published-texts"
import { useId } from "react"
import { useTranslation } from "react-i18next"
import { DarkCtaBandUI } from "@/components/ui/DarkCtaBandUI"
import { SectionIconTile } from "@/components/ui/SectionIconTile"
import enCalendarDarkShot from "@/modules/home/assets/screenshots/en-calendar-dark.webp"
import enCalendarShot from "@/modules/home/assets/screenshots/en-calendar.webp"
import frCalendarDarkShot from "@/modules/home/assets/screenshots/fr-calendar-dark.webp"
import frCalendarShot from "@/modules/home/assets/screenshots/fr-calendar.webp"
import { ScreenshotCrop } from "@/modules/home/components/ScreenshotCrop"

const GITHUB_URL = "https://github.com/timecalendar/timecalendar"
const STATUS_URL = "https://status.timecalendar.app/"

const linkSx = {
  color: "text.primary",
  fontWeight: 650,
  fontSize: "0.9375rem",
  textDecoration: "underline",
  textDecorationColor: "accent.brand",
  textDecorationThickness: "2px",
  textUnderlineOffset: "4px",
  "&:hover": { color: "accent.fg" },
} as const

export type AboutBetaUIProps = {
  /** Whether the text mentions the optional account. */
  withAccount?: boolean
}

export function AboutBetaUI({
  withAccount = accountTextsArePublic(),
}: AboutBetaUIProps) {
  const { t, i18n } = useTranslation("about")
  const openSourceId = useId()
  const isEn = i18n.resolvedLanguage?.startsWith("en") ?? false
  const calendarSrc = isEn ? enCalendarShot : frCalendarShot
  const calendarDarkSrc = isEn ? enCalendarDarkShot : frCalendarDarkShot

  return (
    <>
      <Box
        component="section"
        aria-labelledby={openSourceId}
        sx={{ py: { xs: 10, md: 14 } }}
      >
        <Container maxWidth="lg">
          <Box
            sx={{
              display: "grid",
              gridTemplateColumns: { xs: "1fr", md: "1fr 1fr" },
              gap: { xs: 3, md: 8 },
              alignItems: "end",
              mb: { xs: 5, md: 7 },
            }}
          >
            <Stack spacing={2.5}>
              <SectionIconTile icon={<CodeRounded />} />
              <Typography
                id={openSourceId}
                variant="h2"
                component="h2"
                sx={{
                  fontSize: { xs: "1.8rem", md: "2.35rem" },
                  lineHeight: 1.1,
                  letterSpacing: "-0.03em",
                }}
              >
                {t("openSource.title")}
              </Typography>
            </Stack>
            <Stack spacing={2.5}>
              <Typography
                sx={{
                  color: "text.secondary",
                  fontSize: "1.025rem",
                  lineHeight: 1.65,
                }}
              >
                {t(
                  withAccount
                    ? "openSource.bodyWithAccount"
                    : "openSource.body",
                )}
              </Typography>
              <Stack
                direction="row"
                spacing={4}
                useFlexGap
                sx={{ flexWrap: "wrap" }}
              >
                <MuiLink
                  href={GITHUB_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  sx={linkSx}
                >
                  {t("openSource.github")}
                </MuiLink>
                <MuiLink
                  href={STATUS_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  sx={linkSx}
                >
                  {t("openSource.status")}
                </MuiLink>
                <MuiLink href="mailto:hello@timecalendar.app" sx={linkSx}>
                  {t("openSource.contact")}
                </MuiLink>
              </Stack>
            </Stack>
          </Box>

          {/* Warm yellow visual plate behind real vertical week crop */}
          <Box
            sx={(theme) => ({
              borderRadius: "28px",
              backgroundColor: "#FFE15A",
              px: { xs: 3, sm: 8 },
              pt: { xs: 5, sm: 7 },
              pb: 0,
              overflow: "hidden",
              ...theme.applyStyles("dark", { backgroundColor: "#332A0E" }),
            })}
          >
            <ScreenshotCrop
              src={calendarSrc}
              darkSrc={calendarDarkSrc}
              alt={t("openSource.visualAlt")}
              y={330}
              h={1540}
              radius={22}
              sx={{
                width: { xs: "94%", sm: "52%" },
                mx: "auto",
                borderBottomLeftRadius: 0,
                borderBottomRightRadius: 0,
                borderBottom: 0,
              }}
            />
          </Box>
        </Container>
      </Box>

      <DarkCtaBandUI
        title={t("closing.title")}
        subtitle={t("closing.subtitle")}
        buttonLabel={t("closing.openWeb")}
        buttonTo="/app"
        lang={isEn ? "en" : "fr"}
      />
    </>
  )
}
