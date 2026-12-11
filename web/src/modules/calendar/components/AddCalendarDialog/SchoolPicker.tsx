import SearchRounded from "@mui/icons-material/SearchRounded"
import InputAdornment from "@mui/material/InputAdornment"
import Stack from "@mui/material/Stack"
import TextField from "@mui/material/TextField"
import { useState } from "react"
import { SuspenseErrorBoundary } from "@/components/SuspenseErrorBoundary"
import type { SchoolOption } from "../../types"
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
  const [query, setQuery] = useState("")
  return (
    <Stack spacing={3}>
      <TextField
        autoFocus
        fullWidth
        placeholder="Rechercher votre université ou école"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        slotProps={{
          htmlInput: { "aria-label": "Rechercher un établissement" },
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
        fallback={<LoadingSpinnerUI label="Chargement des établissements" />}
        errorTitle="Impossible de charger les établissements"
        errorDescription="Vous pouvez importer un lien iCal à la place."
      >
        <SchoolResults query={query} onPick={onPick} />
      </SuspenseErrorBoundary>
    </Stack>
  )
}
