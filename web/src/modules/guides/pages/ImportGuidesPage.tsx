import LinkRounded from "@mui/icons-material/LinkRounded"
import Box from "@mui/material/Box"
import Container from "@mui/material/Container"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import type { Theme } from "@mui/material/styles"
import { useState } from "react"
import { useTranslation } from "react-i18next"
import { ButtonLink, TextLink } from "@/components/RouterLink"
import { DarkCtaBandUI } from "@/components/ui/DarkCtaBandUI"
import { SectionIconTile } from "@/components/ui/SectionIconTile"
import {
  IMPORT_GUIDES,
  type ImportGuideName,
} from "@/modules/guides/business/importGuides"
import { ImportGuide } from "@/modules/guides/components/ImportGuide"

const schoolsLinkSx = {
  fontSize: "0.9375rem",
  fontWeight: 650,
  color: "text.primary",
  textDecoration: "underline",
  textDecorationColor: "accent.brand",
  textDecorationThickness: "2px",
  textUnderlineOffset: "4px",
  "&:hover": { color: "accent.fg" },
} as const

const tabSx = (isSelected: boolean) => (theme: Theme) => {
  const { palette } = theme.vars ?? theme
  return {
    appearance: "none",
    cursor: "pointer",
    px: 3.5,
    py: 1.75,
    borderRadius: "12px",
    border: "1px solid",
    borderColor: isSelected ? palette.accent.default : palette.border.default,
    backgroundColor: isSelected ? palette.accent.default : palette.bg.surface,
    color: isSelected ? palette.fg.onAccent : palette.fg.default,
    fontFamily: "inherit",
    fontSize: "0.95rem",
    fontWeight: 700,
    transition: "background-color 140ms ease, border-color 140ms ease",
    "&:hover": { borderColor: palette.accent.default },
    "&:focus-visible": {
      outline: `2px solid ${palette.border.focus}`,
      outlineOffset: 2,
    },
  }
}

/** Standalone public step-by-step iCal import guides for ADE, Celcat, Hyperplanning and generic intranets. */
export function ImportGuidesPage() {
  const { t, i18n } = useTranslation("assistant")
  const [selected, setSelected] = useState<ImportGuideName>("ade")
  const isEn = i18n.resolvedLanguage?.startsWith("en") ?? false
  const active =
    IMPORT_GUIDES.find((guide) => guide.id === selected) ?? IMPORT_GUIDES[0]

  return (
    <>
      <Box
        component="section"
        sx={{
          pt: { xs: 7, md: 12 },
          pb: { xs: 7, md: 9 },
          borderBottom: 1,
          borderColor: "border.subtle",
        }}
      >
        <Container maxWidth="lg">
          <Box
            sx={{
              display: "grid",
              gridTemplateColumns: { xs: "1fr", md: "1.1fr 0.9fr" },
              gap: { xs: 5, md: 8 },
              alignItems: "end",
            }}
          >
            <Stack spacing={3}>
              <SectionIconTile icon={<LinkRounded />} />
              <Typography
                variant="display"
                component="h1"
                sx={{
                  fontSize: { xs: "2.25rem", sm: "2.85rem", md: "3.4rem" },
                  lineHeight: 1.04,
                  letterSpacing: "-0.04em",
                }}
              >
                {t("guides.hero.title")}
              </Typography>
            </Stack>

            <Stack spacing={3} sx={{ pb: { md: 0.5 } }}>
              <Typography
                sx={{
                  color: "text.secondary",
                  fontSize: { xs: "1rem", md: "1.08rem" },
                  lineHeight: 1.6,
                }}
              >
                {t("guides.hero.subtitle")}
              </Typography>
              <Stack
                direction={{ xs: "column", sm: "row" }}
                spacing={3}
                sx={{ alignItems: { xs: "flex-start", sm: "center" } }}
              >
                <ButtonLink to="/app" size="large" variant="soft" forward>
                  {t("guides.hero.openWeb")}
                </ButtonLink>
                <TextLink to="/ecoles" sx={schoolsLinkSx}>
                  {t("guides.hero.schools")}
                </TextLink>
              </Stack>
            </Stack>
          </Box>
        </Container>
      </Box>

      <Box component="section" sx={{ py: { xs: 8, md: 12 } }}>
        <Container maxWidth="lg">
          <Stack
            role="tablist"
            aria-label={t("guides.pickerLabel")}
            direction="row"
            spacing={2}
            useFlexGap
            sx={{ flexWrap: "wrap", mb: { xs: 6, md: 8 } }}
          >
            {IMPORT_GUIDES.map((provider) => {
              const isSelected = provider.id === selected
              return (
                <Box
                  key={provider.id}
                  component="button"
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => setSelected(provider.id)}
                  sx={tabSx(isSelected)}
                >
                  {t(`guides.providers.${provider.id}.name`)}
                </Box>
              )
            })}
          </Stack>

          <Typography
            sx={{
              color: "text.secondary",
              fontSize: "1.05rem",
              mb: { xs: 6, md: 8 },
              maxWidth: 640,
            }}
          >
            {t(`guides.providers.${active.id}.summary`)}
          </Typography>

          <ImportGuide key={active.id} guide={active} />
        </Container>
      </Box>

      <DarkCtaBandUI
        title={t("guides.final.title")}
        subtitle={t("guides.final.body")}
        buttonLabel={t("guides.final.openWeb")}
        buttonTo="/app"
        lang={isEn ? "en" : "fr"}
      />
    </>
  )
}
