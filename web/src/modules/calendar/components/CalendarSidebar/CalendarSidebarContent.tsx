import PaletteOutlined from "@mui/icons-material/PaletteOutlined"
import Box from "@mui/material/Box"
import Divider from "@mui/material/Divider"
import Typography from "@mui/material/Typography"
import { startOfMonth } from "date-fns"
import { memo, useCallback } from "react"
import { useTranslation } from "react-i18next"
import type { ClassCopy } from "@timecalendar/client-core/classes"
import { AppButton } from "@timecalendar/design/components"
import type { ClassMarks } from "../../business/classMarks"
import type { TimetableEvents } from "../../business/eventDates"
import { useToday } from "../../business/useNow"
import type { SavedCalendar, WorkspaceEvent } from "../../types"
import { CalendarList } from "../CalendarList/CalendarList"
import { HiddenClassesButtonUI } from "../HiddenClasses/HiddenClassesButtonUI"
import { MiniMonthCalendar } from "../MiniMonthCalendar/MiniMonthCalendar"
import { StorageStatus } from "../StorageStatus"
import { TasksButtonUI } from "../Tasks/TasksButtonUI"
import { SidebarLiveSection } from "./SidebarLiveSection"
import { SIDEBAR_WIDTH } from "./sidebarWidth"

export type CalendarSidebarContentProps = {
  /** Phone layout: every action also closes the drawer. */
  mobile: boolean
  onClose: () => void
  anchorDate: Date
  now?: Date
  events: TimetableEvents
  calendars: readonly SavedCalendar[]
  marks?: ClassMarks
  goneExams?: readonly ClassCopy[]
  customizedSubjectCount: number
  hiddenCount: number
  /** The tasks that are not done yet. */
  taskCount: number
  onSelectDate: (date: Date) => void
  onOpenEvent: (event: WorkspaceEvent) => void
  onAddCalendar: () => void
  onAddAgain: (calendar: SavedCalendar) => void
  onOpenSubjects: () => void
  onOpenHidden: () => void
  onOpenTasks: () => void
}

/** Mini month, "Mes calendriers", subjects, upcoming exams and the next course. */
export const CalendarSidebarContent = memo(function CalendarSidebarContent({
  mobile,
  onClose,
  anchorDate,
  now,
  events,
  calendars,
  marks,
  goneExams,
  customizedSubjectCount,
  hiddenCount,
  taskCount,
  onSelectDate,
  onOpenEvent,
  onAddCalendar,
  onAddAgain,
  onOpenSubjects,
  onOpenHidden,
  onOpenTasks,
}: CalendarSidebarContentProps) {
  const { t } = useTranslation("calendar")
  const today = useToday()

  const handleSelectDate = useCallback(
    (date: Date) => {
      if (mobile) onClose()
      onSelectDate(date)
    },
    [mobile, onClose, onSelectDate],
  )
  const handleOpenEvent = useCallback(
    (event: WorkspaceEvent) => {
      if (mobile) onClose()
      onOpenEvent(event)
    },
    [mobile, onClose, onOpenEvent],
  )
  const handleAddCalendar = useCallback(() => {
    if (mobile) onClose()
    onAddCalendar()
  }, [mobile, onClose, onAddCalendar])
  const handleAddAgain = useCallback(
    (calendar: SavedCalendar) => {
      if (mobile) onClose()
      onAddAgain(calendar)
    },
    [mobile, onClose, onAddAgain],
  )
  const handleOpenSubjects = useCallback(() => {
    if (mobile) onClose()
    onOpenSubjects()
  }, [mobile, onClose, onOpenSubjects])
  const handleOpenHidden = useCallback(() => {
    if (mobile) onClose()
    onOpenHidden()
  }, [mobile, onClose, onOpenHidden])
  const handleOpenTasks = useCallback(() => {
    if (mobile) onClose()
    onOpenTasks()
  }, [mobile, onClose, onOpenTasks])

  return (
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
        now={now ?? today}
        events={events}
        onSelectDate={handleSelectDate}
      />
      <Divider />
      <CalendarList
        calendars={calendars}
        onAdd={handleAddCalendar}
        onAddAgain={handleAddAgain}
      />
      <AppButton
        variant="soft"
        size="small"
        fullWidth
        startIcon={<PaletteOutlined />}
        onClick={handleOpenSubjects}
        sx={{ justifyContent: "flex-start" }}
      >
        {t("sidebar.subjects", { count: customizedSubjectCount })}
      </AppButton>
      <HiddenClassesButtonUI count={hiddenCount} onOpen={handleOpenHidden} />
      <TasksButtonUI count={taskCount} onOpen={handleOpenTasks} />
      <SidebarLiveSection
        events={events}
        marks={marks}
        goneExams={goneExams}
        now={now}
        onOpenEvent={handleOpenEvent}
      />
      <Typography
        variant="caption"
        sx={{
          color: "text.secondary",
          lineHeight: 1.45,
          px: 1,
          pt: 3,
          borderTop: "1px solid",
          borderColor: "divider",
        }}
      >
        <StorageStatus />
      </Typography>
    </Box>
  )
})
