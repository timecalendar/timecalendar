import { SuspenseErrorBoundary } from "@/components/SuspenseErrorBoundary"
import { AccountGate } from "@/modules/account/components/AccountGate"
import { CalendarWorkspace } from "../components/CalendarWorkspace/CalendarWorkspace"

/** `/app`: the student's personal workspace. */
export function CalendarWorkspacePage() {
  return (
    <SuspenseErrorBoundary>
      <AccountGate>
        <CalendarWorkspace />
      </AccountGate>
    </SuspenseErrorBoundary>
  )
}
