import Box from "@mui/material/Box"
import { EventTilePreview } from "@/design/components"

/** A decorative stack of course tiles beside the welcome text (desktop). */
export function WelcomePreviewUI() {
  return (
    <Box
      aria-hidden
      sx={(theme) => {
        const { palette } = theme.vars ?? theme
        return {
          display: { xs: "none", md: "grid" },
          gap: 3,
          p: 6,
          borderRadius: `${theme.design.radius.xl}px`,
          border: `1px solid ${palette.border.default}`,
          backgroundColor: palette.calendar.canvas,
          boxShadow: palette.elevation.md,
          transform: "rotate(-1.5deg)",
        }
      }}
    >
      <EventTilePreview
        title="Algorithmique avancée"
        time="08:30 – 10:30"
        location="Amphi A"
        color="#3B82F6"
        height={84}
      />
      <EventTilePreview
        title="Bases de données (TD)"
        time="10:45 – 12:15"
        location="Salle B204"
        color="#10B981"
        height={72}
      />
      <EventTilePreview
        title="Développement web (TP)"
        time="14:00 – 17:00"
        location="Labo info 3"
        color="#F59E0B"
        height={104}
      />
    </Box>
  )
}
