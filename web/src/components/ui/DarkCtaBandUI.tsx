import Box from "@mui/material/Box"
import Container from "@mui/material/Container"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { useId } from "react"
import { ButtonLink } from "@/components/RouterLink"
import { AppCTAs } from "@/modules/home/components/AppCTAs"

type DarkCtaBandUIProps = {
  title: string
  subtitle: string
  buttonLabel: string
  buttonTo: "/app" | "/guides" | "/ecoles"
  lang?: "fr" | "en"
  headingComponent?: "h2" | "h3"
  /** When true (default), wraps the card in a full-width section + Container. */
  asSection?: boolean
}

/**
 * Cohesive dark closing CTA card with localized store badges and a high-contrast action button.
 */
export function DarkCtaBandUI({
  title,
  subtitle,
  buttonLabel,
  buttonTo,
  lang,
  headingComponent = "h2",
  asSection = true,
}: DarkCtaBandUIProps) {
  const headingId = useId()

  const card = (
    <Box
      sx={(theme) => ({
        borderRadius: { xs: "24px", md: "32px" },
        backgroundColor: "#141416",
        color: "#FFFFFF",
        border: "1px solid #2A2A2F",
        px: { xs: 5, sm: 8, md: 10 },
        py: { xs: 7, md: 10 },
        display: "grid",
        gridTemplateColumns: { xs: "1fr", md: "1.1fr 0.9fr" },
        gap: { xs: 6, md: 8 },
        alignItems: "center",
        ...theme.applyStyles("dark", {
          backgroundColor: "#18181B",
          borderColor: "#2D2D32",
        }),
      })}
    >
      <Stack spacing={2}>
        <Typography
          id={asSection ? headingId : undefined}
          variant="h2"
          component={headingComponent}
          sx={{
            color: "#FFFFFF",
            fontSize: { xs: "1.75rem", md: "2.25rem" },
            letterSpacing: "-0.03em",
          }}
        >
          {title}
        </Typography>
        <Typography
          sx={{ color: "#C8C7C2", fontSize: "1.025rem", lineHeight: 1.6 }}
        >
          {subtitle}
        </Typography>
      </Stack>

      <Stack
        spacing={3}
        sx={{ alignItems: { xs: "flex-start", md: "flex-end" } }}
      >
        <Stack direction="row" spacing={2} useFlexGap sx={{ flexWrap: "wrap" }}>
          <AppCTAs lang={lang} onDark />
        </Stack>
        <ButtonLink
          to={buttonTo}
          size="large"
          forward
          sx={{
            backgroundColor: "#FFFFFF",
            color: "#141416",
            "&:hover": { backgroundColor: "#E8E8E4" },
          }}
        >
          {buttonLabel}
        </ButtonLink>
      </Stack>
    </Box>
  )

  if (!asSection) {
    return card
  }

  return (
    <Box
      component="section"
      aria-labelledby={headingId}
      sx={{ pb: { xs: 10, md: 14 } }}
    >
      <Container maxWidth="lg">{card}</Container>
    </Box>
  )
}
