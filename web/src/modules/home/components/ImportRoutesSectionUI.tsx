import LinkRounded from "@mui/icons-material/LinkRounded"
import QrCodeScannerRounded from "@mui/icons-material/QrCodeScannerRounded"
import SchoolOutlined from "@mui/icons-material/SchoolOutlined"
import Box from "@mui/material/Box"
import Container from "@mui/material/Container"
import Grid from "@mui/material/Grid"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { useId } from "react"
import { useTranslation } from "react-i18next"
import { TextLink } from "@/components/RouterLink"
import { SectionIconTile } from "@/components/ui/SectionIconTile"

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

const sectionSx = {
  mt: { xs: 8, md: 10 },
  py: { xs: 12, md: 16 },
  backgroundColor: "bg.sunken",
  borderBlock: 1,
  borderColor: "border.subtle",
} as const

const headingSx = {
  fontSize: { xs: "1.85rem", md: "2.35rem" },
  lineHeight: 1.12,
  letterSpacing: "-0.03em",
} as const

const bodySx = { color: "text.secondary", mt: 1.25, lineHeight: 1.6 } as const

/** Ranked list of timetable import methods (directory, iCal link, QR code). */
export function ImportRoutesSectionUI() {
  const { t } = useTranslation("home")
  const connectId = useId()

  return (
    <Box component="section" aria-labelledby={connectId} sx={sectionSx}>
      <Container maxWidth="lg">
        <Grid container spacing={{ xs: 8, md: 12 }}>
          <Grid size={{ xs: 12, md: 5 }}>
            <Stack spacing={3}>
              <Typography
                id={connectId}
                variant="h2"
                component="h2"
                sx={headingSx}
              >
                {t("connect.title")}
              </Typography>
              <Typography
                sx={{
                  color: "text.secondary",
                  fontSize: "1.025rem",
                  lineHeight: 1.65,
                }}
              >
                {t("connect.subtitle")}
              </Typography>
              <Box sx={{ pt: 1 }}>
                <TextLink to="/ecoles" sx={linkSx}>
                  {t("connect.directoryCta")}
                </TextLink>
              </Box>
            </Stack>
          </Grid>

          <Grid size={{ xs: 12, md: 7 }}>
            <Stack component="ul" sx={{ m: 0, p: 0, listStyle: "none" }}>
              <Box component="li" sx={{ pb: 5 }}>
                <Stack
                  direction="row"
                  spacing={3}
                  sx={{ alignItems: "flex-start" }}
                >
                  <SectionIconTile
                    icon={<SchoolOutlined />}
                    variant="paper"
                    size="md"
                  />
                  <Box>
                    <Typography
                      variant="h3"
                      component="h3"
                      sx={{ fontSize: { xs: "1.25rem", md: "1.45rem" } }}
                    >
                      {t("connect.methods.directory.title")}
                    </Typography>
                    <Typography variant="body2" sx={bodySx}>
                      {t("connect.methods.directory.body")}
                    </Typography>
                  </Box>
                </Stack>
              </Box>

              <Box
                component="li"
                sx={{ py: 5, borderTop: 1, borderColor: "border.default" }}
              >
                <Stack
                  direction="row"
                  spacing={3}
                  sx={{ alignItems: "flex-start" }}
                >
                  <SectionIconTile
                    icon={<LinkRounded />}
                    variant="paper"
                    size="md"
                  />
                  <Box>
                    <Typography variant="h3" component="h3">
                      {t("connect.methods.ical.title")}
                    </Typography>
                    <Typography variant="body2" sx={bodySx}>
                      {t("connect.methods.ical.body")}
                    </Typography>
                    <Box sx={{ mt: 2 }}>
                      <TextLink
                        to="/guides"
                        sx={{ ...linkSx, fontSize: "0.875rem" }}
                      >
                        {t("connect.methods.ical.cta")}
                      </TextLink>
                    </Box>
                  </Box>
                </Stack>
              </Box>

              <Box
                component="li"
                sx={{ pt: 5, borderTop: 1, borderColor: "border.default" }}
              >
                <Stack
                  direction="row"
                  spacing={3}
                  sx={{ alignItems: "flex-start" }}
                >
                  <SectionIconTile
                    icon={<QrCodeScannerRounded />}
                    variant="paper"
                    size="md"
                  />
                  <Box>
                    <Typography variant="h3" component="h3">
                      {t("connect.methods.qr.title")}
                    </Typography>
                    <Typography variant="body2" sx={bodySx}>
                      {t("connect.methods.qr.body")}
                    </Typography>
                  </Box>
                </Stack>
              </Box>
            </Stack>
          </Grid>
        </Grid>
      </Container>
    </Box>
  )
}
