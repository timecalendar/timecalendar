import ChevronRightRounded from "@mui/icons-material/ChevronRightRounded"
import Box from "@mui/material/Box"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { SurfaceCard } from "@timecalendar/design/components"
import type { SchoolSummary } from "@/modules/school/types/school"
import { SchoolCardLinkUI } from "./SchoolCardLinkUI"
import { SchoolLogoUI } from "./SchoolLogoUI"

export type SchoolCardUIProps = {
  school: SchoolSummary
  linkLabel: string
  ctaLabel: string
  logoAlt: string
}

/** A school of the directory, linking to its landing page. */
export function SchoolCardUI({
  school,
  linkLabel,
  ctaLabel,
  logoAlt,
}: SchoolCardUIProps) {
  return (
    <SchoolCardLinkUI seoUrl={school.seoUrl} label={linkLabel}>
      <SurfaceCard interactive padding="md" component="article">
        <Stack
          direction="row"
          spacing={3}
          sx={{ alignItems: "center", height: "100%" }}
        >
          <SchoolLogoUI school={school} alt={logoAlt} size={56} />
          <Box sx={{ minWidth: 0, flex: 1 }}>
            <Typography
              variant="title"
              component="h3"
              sx={{
                fontSize: "0.975rem",
                lineHeight: 1.3,
                display: "-webkit-box",
                WebkitLineClamp: 2,
                WebkitBoxOrient: "vertical",
                overflow: "hidden",
              }}
            >
              {school.name}
            </Typography>
            <Typography
              variant="caption"
              component="p"
              sx={{ color: "accent.fg", fontWeight: 650, mt: 0.5 }}
            >
              {ctaLabel}
            </Typography>
          </Box>
          <ChevronRightRounded
            aria-hidden
            sx={{ color: "text.secondary", fontSize: 20, flexShrink: 0 }}
          />
        </Stack>
      </SurfaceCard>
    </SchoolCardLinkUI>
  )
}
