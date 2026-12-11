import PaletteOutlined from "@mui/icons-material/PaletteOutlined"
import Box from "@mui/material/Box"
import Divider from "@mui/material/Divider"
import Drawer from "@mui/material/Drawer"
import { startOfMonth } from "date-fns"
import { AppButton, ThemeModeToggle } from "@/design/components"
import type { ExamOverrides } from "../helpers/examDetection"
import type { WorkspaceStore } from "../store/calendarStore"
import type { SavedCalendar, WorkspaceEvent } from "../types"
import { CalendarList } from "./CalendarList"
import { MiniMonthCalendar } from "./MiniMonthCalendar"
import { NextCourseCard } from "./NextCourseCard"
import { UpcomingExamsPanel } from "./UpcomingExamsPanel"

export const SIDEBAR_WIDTH = 284

export type CalendarSidebarProps = {
  /** Phone layout: a temporary drawer instead of a column. */
  mobile: boolean
  open: boolean
  onClose: () => void
  anchorDate: Date
  now: Date
  events: readonly WorkspaceEvent[]
  calendars: readonly SavedCalendar[]
  nextCourse: WorkspaceEvent | null
  examOverrides: ExamOverrides
  customizedSubjectCount: number
  store: WorkspaceStore
  onSelectDate: (date: Date) => void
  onOpenEvent: (event: WorkspaceEvent) => void
  onAddCalendar: () => void
  onOpenSubjects: () => void
  onExportCalendar: (calendar: SavedCalendar) => void
}

/** Mini month, "Mes calendriers" and the next course. */
export function CalendarSidebar({
  mobile,
  open,
  onClose,
  anchorDate,
  now,
  events,
  calendars,
  nextCourse,
  examOverrides,
  customizedSubjectCount,
  store,
  onSelectDate,
  onOpenEvent,
  onAddCalendar,
  onOpenSubjects,
  onExportCalendar,
}: CalendarSidebarProps) {
  const content = (
    <Box
      sx={{
        width: SIDEBAR_WIDTH,
        height: "100%",
        display: "flex",
        flexDirection: "column",
        gap: 5,
        px: 3,
        py: 4,
        overflowY: "auto",
      }}
    >
      <MiniMonthCalendar
        key={startOfMonth(anchorDate).getTime()}
        anchorDate={anchorDate}
        now={now}
        events={events}
        onSelectDate={(date) => {
          onSelectDate(date)
          if (mobile) onClose()
        }}
      />
      <Divider />
      <CalendarList
        calendars={calendars}
        store={store}
        onAdd={() => {
          if (mobile) onClose()
          onAddCalendar()
        }}
        onExport={onExportCalendar}
      />
      <AppButton
        variant="soft"
        size="small"
        fullWidth
        startIcon={<PaletteOutlined />}
        onClick={() => {
          if (mobile) onClose()
          onOpenSubjects()
        }}
        sx={{ justifyContent: "flex-start" }}
      >
        {customizedSubjectCount > 0
          ? `Matières (${customizedSubjectCount} perso)`
          : "Couleurs & matières"}
      </AppButton>
      <UpcomingExamsPanel
        events={events}
        now={now}
        examOverrides={examOverrides}
        store={store}
        onOpenEvent={(event) => {
          if (mobile) onClose()
          onOpenEvent(event)
        }}
      />
      <Box sx={{ flex: 1 }} />
      {nextCourse && (
        <NextCourseCard
          event={nextCourse}
          now={now}
          onOpen={(event) => {
            if (mobile) onClose()
            onOpenEvent(event)
          }}
        />
      )}
      {mobile && (
        <Box sx={{ display: "flex", justifyContent: "flex-end" }}>
          <ThemeModeToggle />
        </Box>
      )}
    </Box>
  )

  if (mobile)
    return (
      <Drawer
        anchor="left"
        open={open}
        onClose={onClose}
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
