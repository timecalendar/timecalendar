import {
  useOpenWorkspace,
  usePersistentStorage,
} from "../../store/calendarStore"
import { TimetableScreenUI } from "../TimetableScreenUI"
import { OpenedWorkspace } from "./OpenedWorkspace"
import { WorkspaceLoadingUI } from "./WorkspaceLoadingUI"

/**
 * The student's workspace: their saved calendars, in this browser only. An
 * empty workspace means nothing before it is read, so nothing is shown of it.
 */
export function CalendarWorkspace() {
  usePersistentStorage()
  if (useOpenWorkspace()) return <OpenedWorkspace />
  return (
    <TimetableScreenUI>
      <WorkspaceLoadingUI />
    </TimetableScreenUI>
  )
}
