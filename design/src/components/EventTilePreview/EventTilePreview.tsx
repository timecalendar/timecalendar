import PlaceOutlined from "@mui/icons-material/PlaceOutlined"
import Box from "@mui/material/Box"
import Typography from "@mui/material/Typography"
import { resolveEventAppearances } from "../../color/eventAppearance"

export type EventTilePreviewProps = {
  title: string
  /** Preformatted time range, e.g. "08:30 – 10:00". */
  time: string
  location?: string
  /** The course colour, any opaque hex. */
  color: string
  /** Uses the 7:1 increased-contrast appearance. */
  increasedContrast?: boolean
  /** Tile height in px; the content clips below it like a calendar block. */
  height?: number
}

/**
 * A calendar course tile, presentational: tinted surface, hue-matched ink and a
 * left stripe, from the OKLCH event appearance shared with the mobile app.
 */
export const EventTilePreview = ({
  title,
  time,
  location,
  color,
  increasedContrast = false,
  height,
}: EventTilePreviewProps) => {
  const { light, dark } = resolveEventAppearances(color, increasedContrast)
  return (
    <Box
      component="article"
      aria-label={`${title}, ${time}${location ? `, ${location}` : ""}`}
      sx={[
        {
          position: "relative",
          height,
          minHeight: 48,
          overflow: "hidden",
          borderRadius: "8px",
          border: "1px solid",
          paddingBlock: 1.5,
          paddingInlineStart: 3.5,
          paddingInlineEnd: 2.5,
          backgroundColor: light.surface,
          borderColor: light.border,
          color: light.foreground,
          "&::before": {
            content: '""',
            position: "absolute",
            insetBlock: 4,
            insetInlineStart: 4,
            width: 3,
            borderRadius: "8px",
            backgroundColor: light.accent,
          },
          "& .event-secondary": { color: light.secondaryForeground },
        },
        (theme) =>
          theme.applyStyles("dark", {
            backgroundColor: dark.surface,
            borderColor: dark.border,
            color: dark.foreground,
            "&::before": { backgroundColor: dark.accent },
            "& .event-secondary": { color: dark.secondaryForeground },
          }),
      ]}
    >
      <Typography
        component="h3"
        sx={{
          fontSize: "0.8125rem",
          fontWeight: 700,
          lineHeight: 1.3,
          overflow: "hidden",
          textOverflow: "ellipsis",
          whiteSpace: "nowrap",
        }}
      >
        {title}
      </Typography>
      <Typography
        className="event-secondary"
        sx={{ fontSize: "0.75rem", fontWeight: 500, lineHeight: 1.35 }}
      >
        {time}
      </Typography>
      {location && (
        <Typography
          className="event-secondary"
          sx={{
            display: "flex",
            alignItems: "center",
            gap: 0.5,
            fontSize: "0.75rem",
            fontWeight: 500,
            lineHeight: 1.35,
            "& > svg": { fontSize: 13 },
          }}
        >
          <PlaceOutlined aria-hidden />
          {location}
        </Typography>
      )}
    </Box>
  )
}
