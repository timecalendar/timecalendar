import Box from "@mui/material/Box"
import { useState } from "react"
import { useEventSelection } from "../../business/useEventSelection"
import { useTaskEditing } from "../../business/useTaskEditing"
import { useWorkspaceEvents } from "../../business/useWorkspaceEvents"
import { EventDetailSheet } from "../EventDetailSheet/EventDetailSheet"
import { PersonalEventDetailSheetUI } from "../PersonalEvents/PersonalEventDetailSheetUI"
import { EventTasks } from "./EventTasks"
import { TasksButtonUI } from "./TasksButtonUI"
import { TasksSheet } from "./TasksSheet"

export type TasksStoryProps = {
  now: Date
  /** The page is open when the story starts. */
  pageOpen?: boolean
}

const goTo = () => {}
const nothing = () => {}

/** For the stories and the tests: the events, their details and the page. */
export function TasksStory({ now, pageOpen = false }: TasksStoryProps) {
  const editing = useTaskEditing()
  const { events, tasks, taskEvents, openTaskCount, showCalendarNames } =
    useWorkspaceEvents(editing.edited)
  const { selectedEvent, open, openEvent, closeEvent } = useEventSelection(
    events,
    goTo,
  )
  const [isPageOpen, setPageOpen] = useState(pageOpen)
  const isPersonal = selectedEvent?.personalId !== undefined
  const details = selectedEvent && (
    <EventTasks
      key={selectedEvent.key}
      event={selectedEvent}
      tasks={tasks.tasksOf(selectedEvent)}
      editing={editing}
    />
  )
  return (
    <Box component="main" sx={{ p: 4, maxWidth: 320 }}>
      <ul>
        {events.once.map((event) => (
          <li key={event.key}>
            <button type="button" onClick={() => openEvent(event)}>
              {event.title} {event.start.slice(8, 10)}
            </button>
          </li>
        ))}
      </ul>
      <TasksButtonUI count={openTaskCount} onOpen={() => setPageOpen(true)} />
      <EventDetailSheet
        event={isPersonal ? null : selectedEvent}
        open={open && !isPersonal}
        onClose={closeEvent}
        tasks={details}
      />
      <PersonalEventDetailSheetUI
        event={isPersonal ? selectedEvent : null}
        open={open && isPersonal}
        onClose={closeEvent}
        onEdit={nothing}
        onRemove={nothing}
        tasks={details}
      />
      <TasksSheet
        open={isPageOpen}
        onClose={() => setPageOpen(false)}
        tasks={tasks}
        taskEvents={taskEvents}
        events={events.once}
        now={now}
        showCalendarNames={showCalendarNames}
        editing={editing}
        onOpenEvent={(event) => {
          setPageOpen(false)
          openEvent(event)
        }}
      />
    </Box>
  )
}
