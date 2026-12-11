import Box from "@mui/material/Box"
import Typography from "@mui/material/Typography"
import { useTranslation } from "react-i18next"
import { formatTime } from "../../business/dateHelpers"

/** The current time as a separator between today's courses. */
export function NowMarkerUI({ now }: { now: Date }) {
  const { t } = useTranslation("calendar")
  return (
    <Box
      role="separator"
      aria-label={t("dayView.now", { time: formatTime(now) })}
      sx={{
        display: "flex",
        alignItems: "center",
        gap: 2,
        color: "calendar.nowLine",
      }}
    >
      <Typography
        component="span"
        sx={{ fontSize: "0.75rem", fontWeight: 750, color: "accent.fg" }}
      >
        {formatTime(now)}
      </Typography>
      <Box
        sx={{
          position: "relative",
          flex: 1,
          height: 2,
          borderRadius: 1,
          bgcolor: "calendar.nowLine",
        }}
      >
        <Box
          sx={{
            position: "absolute",
            left: -4,
            top: -3,
            width: 8,
            height: 8,
            borderRadius: "50%",
            bgcolor: "calendar.nowLine",
          }}
        />
      </Box>
    </Box>
  )
}
