import { SuspenseErrorBoundary } from "@/components/SuspenseErrorBoundary"
import { i18n } from "@/lib/i18n"
import frCalendar from "@/locales/fr/calendar.json"
import { AccountGate } from "@/modules/account/components/AccountGate"
import { CalendarWorkspace } from "../components/CalendarWorkspace/CalendarWorkspace"

// Bundle and register the French calendar catalog inside the `/app` route chunk
// so `/` stays free of calendar strings while `/app` renders translated offline.
if (!i18n.hasResourceBundle("fr", "calendar")) {
  i18n.addResourceBundle("fr", "calendar", frCalendar, true, false)
}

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
