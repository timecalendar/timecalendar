import Box from "@mui/material/Box"
import Container from "@mui/material/Container"
import MuiLink from "@mui/material/Link"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { accountTextsArePublic } from "@timecalendar/client-core/published-texts"
import { useId } from "react"
import { useTranslation } from "react-i18next"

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

export type OpenSourceSectionUIProps = {
  /** Whether the text mentions the optional account. */
  withAccount?: boolean
}

/** Plain-scale privacy and open-source summary band. */
export function OpenSourceSectionUI({
  withAccount = accountTextsArePublic(),
}: OpenSourceSectionUIProps) {
  const { t } = useTranslation("home")
  const privacyId = useId()

  return (
    <Box
      component="section"
      aria-labelledby={privacyId}
      sx={{ py: { xs: 10, md: 12 } }}
    >
      <Container maxWidth="lg">
        <Stack spacing={3} sx={{ maxWidth: 680 }}>
          <Typography
            id={privacyId}
            variant="h2"
            component="h2"
            sx={{ fontSize: { xs: "1.5rem", md: "1.85rem" } }}
          >
            {t(withAccount ? "privacy.titleWithAccount" : "privacy.title")}
          </Typography>
          <Typography
            sx={{
              color: "text.secondary",
              fontSize: "1.025rem",
              lineHeight: 1.65,
            }}
          >
            {t(withAccount ? "privacy.bodyWithAccount" : "privacy.body")}
          </Typography>
          <Stack
            direction="row"
            spacing={4}
            useFlexGap
            sx={{ flexWrap: "wrap", pt: 0.5 }}
          >
            <MuiLink
              href={GITHUB_URL}
              target="_blank"
              rel="noopener noreferrer"
              sx={linkSx}
            >
              {t("privacy.github")}
            </MuiLink>
            <MuiLink
              href={STATUS_URL}
              target="_blank"
              rel="noopener noreferrer"
              sx={linkSx}
            >
              {t("privacy.status")}
            </MuiLink>
          </Stack>
        </Stack>
      </Container>
    </Box>
  )
}
