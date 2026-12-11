import Box from "@mui/material/Box"
import { useTranslation } from "react-i18next"
import { EventTilePreview } from "@timecalendar/design/components"

/** A decorative stack of course tiles beside the welcome text (desktop). */
export function WelcomePreviewUI() {
  const { t } = useTranslation("calendar")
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
        title={t("welcome.preview.algorithms.title")}
        time="08:30 – 10:30"
        location={t("welcome.preview.algorithms.location")}
        color="#3B82F6"
        height={84}
      />
      <EventTilePreview
        title={t("welcome.preview.databases.title")}
        time="10:45 – 12:15"
        location={t("welcome.preview.databases.location")}
        color="#10B981"
        height={72}
      />
      <EventTilePreview
        title={t("welcome.preview.web.title")}
        time="14:00 – 17:00"
        location={t("welcome.preview.web.location")}
        color="#F59E0B"
        height={104}
      />
    </Box>
  )
}
