import SchoolOutlined from "@mui/icons-material/SchoolOutlined"
import Box from "@mui/material/Box"
import Container from "@mui/material/Container"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { Trans, useTranslation } from "react-i18next"
import { TextLink } from "@/components/RouterLink"
import { SectionIconTile } from "@/components/ui/SectionIconTile"

export function SchoolsHeroUI() {
  const { t } = useTranslation("school")
  return (
    <Box
      component="section"
      sx={{
        pt: { xs: 7, md: 12 },
        pb: { xs: 6, md: 8 },
        borderBottom: 1,
        borderColor: "border.subtle",
      }}
    >
      <Container maxWidth="lg">
        <Box
          sx={{
            display: "grid",
            gridTemplateColumns: { xs: "1fr", md: "1.15fr 0.85fr" },
            gap: { xs: 4, md: 8 },
            alignItems: "end",
          }}
        >
          <Stack spacing={3}>
            <SectionIconTile icon={<SchoolOutlined />} />
            <Typography
              variant="display"
              component="h1"
              sx={{
                fontSize: { xs: "2.25rem", sm: "2.85rem", md: "3.35rem" },
                lineHeight: 1.04,
                letterSpacing: "-0.04em",
              }}
            >
              <Trans t={t} i18nKey="directory.hero.title" />
            </Typography>
          </Stack>

          <Stack spacing={2.5} sx={{ pb: { md: 0.75 } }}>
            <Typography
              sx={{
                color: "text.secondary",
                fontSize: { xs: "1rem", md: "1.08rem" },
                lineHeight: 1.6,
              }}
            >
              {t("directory.hero.subtitle")}
            </Typography>
            <Box>
              <TextLink
                to="/guides"
                sx={{
                  color: "text.primary",
                  fontWeight: 650,
                  fontSize: "0.9375rem",
                  textDecoration: "underline",
                  textDecorationColor: "accent.brand",
                  textDecorationThickness: "2px",
                  textUnderlineOffset: "4px",
                  "&:hover": { color: "accent.fg" },
                }}
              >
                {t("directory.notListed.title")}
              </TextLink>
            </Box>
          </Stack>
        </Box>
      </Container>
    </Box>
  )
}
