import { SuspenseErrorBoundary } from "@/components/SuspenseErrorBoundary"
import { CalendarWorkspace } from "../components/CalendarWorkspace/CalendarWorkspace"

/** `/app`: the student's personal workspace. */
export function CalendarWorkspacePage() {
  return (
    <SuspenseErrorBoundary>
      <CalendarWorkspace />
    </SuspenseErrorBoundary>
  )
}
