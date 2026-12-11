import Box from "@mui/material/Box"
import Drawer from "@mui/material/Drawer"
import {
  CalendarSidebarContent,
  type CalendarSidebarContentProps,
} from "./CalendarSidebarContent"
import { SIDEBAR_WIDTH } from "./sidebarWidth"

export type CalendarSidebarProps = CalendarSidebarContentProps & {
  open: boolean
}

/** The sidebar: a collapsible column on desktop, a drawer on phones. */
export function CalendarSidebar({
  open,
  ...contentProps
}: CalendarSidebarProps) {
  const content = <CalendarSidebarContent {...contentProps} />

  if (contentProps.mobile)
    return (
      <Drawer
        anchor="left"
        open={open}
        onClose={contentProps.onClose}
        slotProps={{
          paper: { "aria-label": "Calendriers et navigation" },
        }}
      >
        {content}
      </Drawer>
    )

  return (
    <Box
      component="aside"
      aria-label="Calendriers et navigation"
      aria-hidden={!open}
      inert={!open}
      sx={(theme) => ({
        flexShrink: 0,
        width: open ? SIDEBAR_WIDTH : 0,
        overflow: "hidden",
        borderRight: open ? "1px solid" : "none",
        borderColor: "divider",
        bgcolor: "calendar.chrome",
        transition: theme.transitions.create("width", {
          duration: theme.transitions.duration.standard,
        }),
        "@media (prefers-reduced-motion: reduce)": { transition: "none" },
      })}
    >
      {content}
    </Box>
  )
}
