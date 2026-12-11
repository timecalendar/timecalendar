import Box from "@mui/material/Box"
import { Link } from "@tanstack/react-router"
import type { ReactNode } from "react"
import { BrandMark, ThemeModeToggle } from "@/design/components"

/** A bare header and a centred body, for the states without a timetable. */
export function StateShellUI({ children }: { children: ReactNode }) {
  return (
    <Box
      sx={{
        minHeight: "100dvh",
        display: "flex",
        flexDirection: "column",
        bgcolor: "calendar.canvas",
      }}
    >
      <Box
        component="header"
        sx={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          minHeight: { xs: 56, md: 64 },
          px: { xs: 3, md: 4 },
          borderBottom: "1px solid",
          borderColor: "divider",
          bgcolor: "background.paper",
        }}
      >
        <Box
          component={Link}
          to="/"
          aria-label="TimeCalendar, accueil"
          sx={{ display: "inline-flex", textDecoration: "none" }}
        >
          <BrandMark size="sm" />
        </Box>
        <ThemeModeToggle />
      </Box>
      <Box
        component="main"
        sx={{ flex: 1, display: "grid", placeItems: "center", px: 4 }}
      >
        {children}
      </Box>
    </Box>
  )
}
