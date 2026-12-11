import Box from "@mui/material/Box"
import Container from "@mui/material/Container"
import MuiLink from "@mui/material/Link"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { BrandMark } from "@/design/components"
import { TextLink } from "@/modules/shared/components/RouterLink"

const linkSx = {
  color: "text.secondary",
  fontWeight: 500,
  textDecoration: "none",
  "&:hover": { color: "text.primary", textDecoration: "underline" },
} as const

export function Footer() {
  return (
    <Box
      component="footer"
      aria-label="Site footer"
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
            <Typography variant="body2" sx={{ color: "text.secondary" }}>
              © TimeCalendar ·{" "}
              <MuiLink
                href="https://github.com/timecalendar/timecalendar"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Code source sur GitHub (ouvre dans un nouvel onglet)"
                sx={linkSx}
              >
                Code source
              </MuiLink>
            </Typography>
          </Stack>

          <Stack
            component="nav"
            aria-label="Liens du pied de page"
            direction="row"
            useFlexGap
            spacing={5}
            sx={{ flexWrap: "wrap", typography: "body2" }}
          >
            <MuiLink
              href="https://status.timecalendar.app/"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Statut du service (ouvre dans un nouvel onglet)"
              sx={linkSx}
            >
              Statut
            </MuiLink>
            <TextLink to="/about" sx={linkSx}>
              À propos
            </TextLink>
            <TextLink to="/support" sx={linkSx}>
              Aide
            </TextLink>
            <TextLink to="/privacy-policy" sx={linkSx}>
              Politique de confidentialité
            </TextLink>
          </Stack>
        </Stack>
      </Container>
    </Box>
  )
}
