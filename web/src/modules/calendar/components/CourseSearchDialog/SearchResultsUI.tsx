import Box from "@mui/material/Box"
import Button from "@mui/material/Button"
import Typography from "@mui/material/Typography"
import { useTranslation } from "react-i18next"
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
  hasMore: boolean
  /** With the keyboard, the arrows of the field go on from there. */
  onShowMore: (withKeyboard: boolean) => void
}

/** The palette's listbox and its button for more, or a hint when nothing matches. */
export function SearchResultsUI({
  results,
  hasQuery,
  listboxId,
  optionId,
  activeIndex,
  showCalendar,
  onHover,
  onPick,
  hasMore,
  onShowMore,
}: SearchResultsUIProps) {
  const { t } = useTranslation("calendar")
  if (results.length === 0)
    return (
      <Box sx={{ px: 4, py: 6, textAlign: "center", color: "text.secondary" }}>
        <Typography variant="body2">
          {hasQuery ? t("search.noMatch") : t("search.noUpcoming")}
        </Typography>
      </Box>
    )
  return (
    <>
      <Box
        component="ul"
        role="listbox"
        id={listboxId}
        aria-label={
          hasQuery ? t("search.resultsLabel") : t("search.upcomingCourses")
        }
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
      {hasMore && (
        <Box sx={{ px: 2, py: 1, flexShrink: 0 }}>
          <Button
            fullWidth
            // The field keeps the focus, and a phone does not open its keyboard.
            onMouseDown={(event) => event.preventDefault()}
            onClick={(event) => onShowMore(event.detail === 0)}
          >
            {t("search.showMore")}
          </Button>
        </Box>
      )}
    </>
  )
}
