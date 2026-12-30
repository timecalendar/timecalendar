import Box from "@mui/material/Box"
import { useMemo } from "react"
import type { ClassCopy } from "@timecalendar/client-core/classes"
import type { ClassMarks } from "../../business/classMarks"
import {
  isExamApart,
  nextDates,
  type TimetableEvents,
} from "../../business/eventDates"
import { collectGoneExams } from "../../business/hiddenClasses"
import { findNextCourse } from "../../business/nextCourse"
import { useNow } from "../../business/useNow"
import type { WorkspaceEvent } from "../../types"
import { NextCourseCardUI } from "../NextCourseCardUI"
import { UpcomingExamsPanel } from "../UpcomingExamsPanel/UpcomingExamsPanel"

export type SidebarLiveSectionProps = {
  events: TimetableEvents
  marks?: ClassMarks
  goneExams?: readonly ClassCopy[]
  now?: Date
  onOpenEvent: (event: WorkspaceEvent) => void
}

/**
 * The time-sensitive panels of the sidebar (upcoming exams and next course).
 * Subscribing to `useNow()` here keeps the 30 s tick out of the workspace tree,
 * timed grid, mini month, and calendar list.
 */
export function SidebarLiveSection({
  events,
  marks,
  goneExams: providedGoneExams,
  now: providedNow,
  onOpenEvent,
}: SidebarLiveSectionProps) {
  const liveNow = useNow()
  const now = providedNow ?? liveNow
  const goneExams = useMemo(
    () => providedGoneExams ?? (marks ? collectGoneExams(marks, now) : []),
    [providedGoneExams, marks, now],
  )
  const nextCourse = useMemo(() => findNextCourse(events, now), [events, now])
  const examDates = useMemo(
    () => nextDates(events, now, { hasOwnLine: isExamApart }),
    [events, now],
  )

  return (
    <>
      <UpcomingExamsPanel
        events={examDates}
        goneExams={goneExams}
        now={now}
        onOpenEvent={onOpenEvent}
      />
      <Box sx={{ flex: 1 }} />
      {nextCourse && (
        <NextCourseCardUI event={nextCourse} now={now} onOpen={onOpenEvent} />
      )}
    </>
  )
}
