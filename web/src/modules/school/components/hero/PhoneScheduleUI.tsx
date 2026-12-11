import Box from "@mui/material/Box"
import Stack from "@mui/material/Stack"
import { EventTilePreview } from "@/design/components"

const HOURS = ["8h", "10h", "12h", "14h"]
const HOUR_HEIGHT = 64

const courses = [
  {
    title: "Mathématiques",
    time: "8h – 10h",
    location: "Salle A201",
    color: "#2196F3",
    top: 0,
  },
  {
    title: "Physique",
    time: "10h – 12h",
    location: "Labo B105",
    color: "#4CAF50",
    top: 64,
  },
  {
    title: "TD Chimie",
    time: "13h – 15h",
    location: "C302",
    color: "#FF9800",
    top: 160,
  },
]

/** Today's sample courses next to an hour ruler, drawn with the calendar's own tiles. */
export function PhoneScheduleUI() {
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
        {courses.map((course) => (
          <Box
            key={course.title}
            sx={{ position: "absolute", top: course.top, left: 0, right: 0 }}
          >
            <EventTilePreview {...course} height={58} />
          </Box>
        ))}
      </Box>
    </Stack>
  )
}
