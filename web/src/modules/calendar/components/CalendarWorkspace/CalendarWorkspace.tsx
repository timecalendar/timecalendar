import {
  useOpenWorkspace,
  usePersistentStorage,
} from "../../store/calendarStore"
import { OpenedWorkspace } from "./OpenedWorkspace"
import { WorkspaceLoading } from "./WorkspaceLoading"

/**
 * The student's workspace: their saved calendars, in this browser only. An
 * empty workspace means nothing before it is ready, so nothing is shown of it.
 */
export function CalendarWorkspace() {
  usePersistentStorage()
  return useOpenWorkspace() ? <OpenedWorkspace /> : <WorkspaceLoading />
}
