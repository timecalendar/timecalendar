import Box from "@mui/material/Box"
import Typography from "@mui/material/Typography"
import type { WorkspaceEvent } from "../../types"
import { SearchResultUI } from "./SearchResultUI"

export type SearchResultsUIProps = {
  results: readonly WorkspaceEvent[]
  hasQuery: boolean
  listboxId: string
  optionId: (index: number) => string
  activeIndex: number
  showCalendar: boolean
  onHover: (index: number) => void
  onPick: (event: WorkspaceEvent) => void
}

/** The palette's listbox, or a hint when nothing matches. */
export function SearchResultsUI({
  results,
  hasQuery,
  listboxId,
  optionId,
  activeIndex,
  showCalendar,
  onHover,
  onPick,
}: SearchResultsUIProps) {
  if (results.length === 0)
    return (
      <Box sx={{ px: 4, py: 6, textAlign: "center", color: "text.secondary" }}>
        <Typography variant="body2">
          {hasQuery
            ? "Essayez un autre mot : le nom du cours, une salle ou un enseignant."
            : "Aucun cours à venir dans les calendriers affichés."}
        </Typography>
      </Box>
    )
  return (
    <Box
      component="ul"
      role="listbox"
      id={listboxId}
      aria-label={hasQuery ? "Résultats de recherche" : "Prochains cours"}
      sx={{
        listStyle: "none",
        m: 0,
        px: 2,
        pb: 2,
        overflowY: "auto",
        flex: 1,
        minHeight: 0,
      }}
    >
      {results.map((event, index) => (
        <SearchResultUI
          key={event.key}
          id={optionId(index)}
          event={event}
          selected={index === activeIndex}
          showCalendar={showCalendar}
          onHover={() => onHover(index)}
          onPick={() => onPick(event)}
        />
      ))}
    </Box>
  )
}
