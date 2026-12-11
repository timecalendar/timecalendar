import Box from "@mui/material/Box"
import Stack from "@mui/material/Stack"
import { useTranslation } from "react-i18next"
import { EventTilePreview } from "@timecalendar/design/components"

const HOURS = ["8h", "10h", "12h", "14h"]
const HOUR_HEIGHT = 64

const courses = [
  { key: "maths", time: "8h – 10h", color: "#2196F3", top: 0 },
  { key: "physics", time: "10h – 12h", color: "#4CAF50", top: 64 },
  { key: "chemistry", time: "13h – 15h", color: "#FF9800", top: 160 },
] as const

/** Today's sample courses next to an hour ruler, drawn with the calendar's own tiles. */
export function PhoneScheduleUI() {
  const { t } = useTranslation("school")
  return (
    <Stack direction="row" spacing={2}>
      <Box sx={{ position: "relative", width: 22, flexShrink: 0 }}>
        {HOURS.map((hour, index) => (
          <Box
            key={hour}
            component="span"
            sx={{
              position: "absolute",
              top: index * HOUR_HEIGHT,
              fontSize: 10,
              color: "text.secondary",
            }}
          >
            {hour}
          </Box>
        ))}
      </Box>
      <Box sx={{ position: "relative", flex: 1 }}>
        {courses.map(({ key, time, color, top }) => (
          <Box key={key} sx={{ position: "absolute", top, left: 0, right: 0 }}>
            <EventTilePreview
              title={t(`hero.phone.courses.${key}.title`)}
              location={t(`hero.phone.courses.${key}.location`)}
              time={time}
              color={color}
              height={58}
            />
          </Box>
        ))}
      </Box>
    </Stack>
  )
}
