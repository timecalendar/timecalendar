import { useState } from "react"
import type { SchoolOption } from "../../types"
import type { CalendarAddedHandler } from "./addCalendarTab"
import { SchoolPicker } from "./SchoolPicker"
import { SchoolSetup } from "./SchoolSetup"

/** The school tab: pick a school, then its groups (or an iCal link). */
export function SchoolTab({ onDone }: { onDone: CalendarAddedHandler }) {
  const [school, setSchool] = useState<SchoolOption | null>(null)
  return school ? (
    <SchoolSetup
      school={school}
      onBack={() => setSchool(null)}
      onDone={onDone}
    />
  ) : (
    <SchoolPicker onPick={setSchool} />
  )
}
