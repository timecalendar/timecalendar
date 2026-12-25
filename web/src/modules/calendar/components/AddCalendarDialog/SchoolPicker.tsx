import SearchRounded from "@mui/icons-material/SearchRounded"
import InputAdornment from "@mui/material/InputAdornment"
import Stack from "@mui/material/Stack"
import { useState } from "react"
import { useTranslation } from "react-i18next"
import { SuspenseErrorBoundary } from "@/components/SuspenseErrorBoundary"
import type { SchoolOption } from "../../types"
import { CalendarTextFieldUI } from "../CalendarTextFieldUI"
import { LoadingSpinnerUI } from "./LoadingSpinnerUI"
import { SchoolResults } from "./SchoolResults"

/**
 * A search field over the schools. The query is a live filter, not a
 * submitted form, so it stays local state.
 */
export function SchoolPicker({
  onPick,
}: {
  onPick: (school: SchoolOption) => void
}) {
  const { t } = useTranslation("calendar")
  const [query, setQuery] = useState("")
  return (
    <Stack spacing={3}>
      <CalendarTextFieldUI
        autoFocus
        fullWidth
        placeholder={t("addCalendar.school.searchPlaceholder")}
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        slotProps={{
          htmlInput: { "aria-label": t("addCalendar.school.searchLabel") },
          input: {
            startAdornment: (
              <InputAdornment position="start">
                <SearchRounded fontSize="small" />
              </InputAdornment>
            ),
          },
        }}
      />
      <SuspenseErrorBoundary
        fallback={
          <LoadingSpinnerUI label={t("addCalendar.school.loadingSchools")} />
        }
        errorTitle={t("addCalendar.school.schoolsError")}
        errorDescription={t("addCalendar.school.icalInstead")}
      >
        <SchoolResults query={query} onPick={onPick} />
      </SuspenseErrorBoundary>
    </Stack>
  )
}
