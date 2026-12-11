import Stack from "@mui/material/Stack"
import { ExamsCardUI } from "./ExamsCardUI"
import { TasksChecklistCardUI } from "./TasksChecklistCardUI"

/** Interactive Event + Checklist card stacked above the separate Exams card. */
export function TasksInteractiveCards() {
  return (
    <Stack spacing={3.5}>
      <TasksChecklistCardUI />
      <ExamsCardUI />
    </Stack>
  )
}
