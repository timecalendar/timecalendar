import { screen, within } from "@testing-library/react"
import type { Day } from "@timecalendar/client-core/events"
import { Toaster } from "@timecalendar/design/components"
import { useRef } from "react"
import { useEventSelection } from "../business/useEventSelection"
import { usePersonalEventForm } from "../business/usePersonalEventForm"
import { useTaskEditing } from "../business/useTaskEditing"
import { useTimetableNavigation } from "../business/useTimetableNavigation"
import { useWorkspaceEvents } from "../business/useWorkspaceEvents"
import { WorkspaceNotices } from "../components/CalendarWorkspace/WorkspaceNotices"
import { CalendarViewportUI } from "../components/CalendarViewportUI"
import { PersonalEventDialogs } from "../components/PersonalEvents/PersonalEventDialogs"
import { PrintScheduleViewUI } from "../components/PrintScheduleView/PrintScheduleViewUI"
import type { CalendarViewMode } from "../types"

/** The timetable with the details and the form of the student's own events. */
export function SeriesPage({
  day,
  view = "agenda",
  mobile = false,
}: {
  day: Day
  view?: CalendarViewMode
  mobile?: boolean
}) {
  const taskEditing = useTaskEditing()
  const { events, tasks } = useWorkspaceEvents(taskEditing.edited)
  const navigation = useTimetableNavigation({
    events,
    view,
    mobile,
    initialAnchor: () => new Date(`${day}T00:00:00`),
  })
  const selection = useEventSelection(events, navigation.goTo)
  const form = usePersonalEventForm()
  const mainRef = useRef<HTMLElement>(null)
  const { anchor, timelineView, weekEvents } = navigation
  return (
    <main ref={mainRef} tabIndex={-1}>
      <button onClick={() => navigation.goTo(new Date(2026, 9, 15))}>
        {"First week"}
      </button>
      <button onClick={() => form.openNew(new Date(2026, 9, 15))}>
        {"New event"}
      </button>
      <CalendarViewportUI
        weekEvents={weekEvents}
        events={events}
        view={timelineView}
        anchorDate={anchor}
        now={new Date("2026-10-12T00:00:00")}
        mobile={mobile}
        showCalendar={false}
        onSelectEvent={selection.openEvent}
        onJumpTo={navigation.goTo}
      />
      <PersonalEventDialogs
        events={events}
        selection={selection}
        form={form}
        onPlaced={navigation.goTo}
        mainRef={mainRef}
        tasks={tasks}
        taskEditing={taskEditing}
      />
      <PrintScheduleViewUI
        title="Mon calendrier"
        events={weekEvents}
        view={timelineView}
        anchorDate={anchor}
      />
      <WorkspaceNotices />
      <Toaster />
    </main>
  )
}

/** The only event of a day in the agenda. */
export const tileOn = (day: string) =>
  within(screen.getByRole("region", { name: day })).getByRole("button")
