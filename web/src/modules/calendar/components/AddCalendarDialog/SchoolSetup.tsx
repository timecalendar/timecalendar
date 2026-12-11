import Stack from "@mui/material/Stack"
import { useTranslation } from "react-i18next"
import { SuspenseErrorBoundary } from "@/components/SuspenseErrorBoundary"
import type { SchoolOption } from "../../types"
import type { CalendarAddedHandler } from "./addCalendarTab"
import { LoadingSpinnerUI } from "./LoadingSpinnerUI"
import { SchoolGroups } from "./SchoolGroups"
import { SchoolHeaderUI } from "./SchoolHeaderUI"

/** A picked school: its groups, or the export assistant and an iCal link. */
export function SchoolSetup({
  school,
  onBack,
  onDone,
}: {
  school: SchoolOption
  onBack: () => void
  onDone: CalendarAddedHandler
}) {
  const { t } = useTranslation("calendar")
  return (
    <Stack spacing={4}>
      <SchoolHeaderUI school={school} onBack={onBack} />
      <SuspenseErrorBoundary
        fallback={
          <LoadingSpinnerUI label={t("addCalendar.school.loadingGroups")} />
        }
        errorTitle={t("addCalendar.school.groupsError")}
        errorDescription={t("addCalendar.school.icalInstead")}
        resetKeys={[school.id]}
      >
        <SchoolGroups school={school} onDone={onDone} />
      </SuspenseErrorBoundary>
    </Stack>
  )
}
