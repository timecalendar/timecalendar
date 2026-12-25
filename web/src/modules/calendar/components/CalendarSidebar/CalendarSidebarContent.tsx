import PaletteOutlined from "@mui/icons-material/PaletteOutlined"
import Box from "@mui/material/Box"
import Divider from "@mui/material/Divider"
import Typography from "@mui/material/Typography"
import { startOfMonth } from "date-fns"
import { useMemo } from "react"
import { useTranslation } from "react-i18next"
import type { ClassCopy } from "@timecalendar/client-core/classes"
import { AppButton } from "@timecalendar/design/components"
import type { SavedCalendar, WorkspaceEvent } from "../../types"
import { CalendarList } from "../CalendarList/CalendarList"
import { HiddenClassesButtonUI } from "../HiddenClasses/HiddenClassesButtonUI"
import { MiniMonthCalendar } from "../MiniMonthCalendar/MiniMonthCalendar"
import {
  isExamApart,
  nextDates,
  type TimetableEvents,
} from "../../business/eventDates"
import { findNextCourse } from "../../business/nextCourse"
import { NextCourseCardUI } from "../NextCourseCardUI"
import { TasksButtonUI } from "../Tasks/TasksButtonUI"
import { StorageStatus } from "../StorageStatus"
import { UpcomingExamsPanel } from "../UpcomingExamsPanel/UpcomingExamsPanel"
import { SIDEBAR_WIDTH } from "./sidebarWidth"

export type CalendarSidebarContentProps = {
  /** Phone layout: every action also closes the drawer. */
  mobile: boolean
  onClose: () => void
  anchorDate: Date
  now: Date
  events: TimetableEvents
  calendars: readonly SavedCalendar[]
  goneExams: readonly ClassCopy[]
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
export function CalendarSidebarContent({
  mobile,
  onClose,
  anchorDate,
  now,
  events,
  calendars,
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
  const nextCourse = useMemo(() => findNextCourse(events, now), [events, now])
  const examDates = useMemo(
    () => nextDates(events, now, { hasOwnLine: isExamApart }),
    [events, now],
  )

  /** Runs `action`, closing the phone drawer first. */
  const closing =
    <A extends unknown[]>(action: (...args: A) => void) =>
    (...args: A) => {
      if (mobile) onClose()
      action(...args)
    }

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
        now={now}
        events={events}
        onSelectDate={closing(onSelectDate)}
      />
      <Divider />
      <CalendarList
        calendars={calendars}
        onAdd={closing(onAddCalendar)}
        onAddAgain={closing(onAddAgain)}
      />
      <AppButton
        variant="soft"
        size="small"
        fullWidth
        startIcon={<PaletteOutlined />}
        onClick={closing(onOpenSubjects)}
        sx={{ justifyContent: "flex-start" }}
      >
        {t("sidebar.subjects", { count: customizedSubjectCount })}
      </AppButton>
      <HiddenClassesButtonUI
        count={hiddenCount}
        onOpen={closing(onOpenHidden)}
      />
      <TasksButtonUI count={taskCount} onOpen={closing(onOpenTasks)} />
      <UpcomingExamsPanel
        events={examDates}
        goneExams={goneExams}
        now={now}
        onOpenEvent={closing(onOpenEvent)}
      />
      <Box sx={{ flex: 1 }} />
      {nextCourse && (
        <NextCourseCardUI
          event={nextCourse}
          now={now}
          onOpen={closing(onOpenEvent)}
        />
      )}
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
}
