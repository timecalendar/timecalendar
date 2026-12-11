import Box from "@mui/material/Box"
import type { ReactNode } from "react"
import { SCREEN_ONLY_CLASS } from "./PrintScheduleView/printStyles"

/** The full-height timetable screen; hidden when printing. */
export function TimetableScreenUI({ children }: { children: ReactNode }) {
  return (
    <Box
      className={SCREEN_ONLY_CLASS}
      sx={{
        height: "100dvh",
        display: "flex",
        flexDirection: "column",
        bgcolor: "calendar.canvas",
        overflow: "hidden",
      }}
    >
      {children}
    </Box>
  )
}
