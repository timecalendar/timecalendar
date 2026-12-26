import Box from "@mui/material/Box"
import { useEffect, useId, useRef, type KeyboardEvent } from "react"
import { useTranslation } from "react-i18next"
import type { WorkspaceEvent } from "../../types"
import { SearchFieldUI } from "./SearchFieldUI"
import { searchKeyAction, searchStatus } from "./searchKeys"
import { SearchResultsUI } from "./SearchResultsUI"
import { SearchToolbarUI } from "./SearchToolbarUI"
import { useCourseSearch } from "./useCourseSearch"

export type SearchPanelProps = {
  events: readonly WorkspaceEvent[]
  readExams?: () => readonly WorkspaceEvent[]
  now: Date
  onPick: (event: WorkspaceEvent) => void
  onClose: () => void
  showCalendar?: boolean
  label: string
  phone: boolean
}

/** The palette's content: a combobox over the ranked courses. */
export function SearchPanel({
  events,
  readExams,
  now,
  onPick,
  onClose,
  showCalendar = false,
  label,
  phone,
}: SearchPanelProps) {
  const { t } = useTranslation("calendar")
  const search = useCourseSearch(events, now, readExams)
  const { results, activeIndex, hasMore, hasQuery } = search
  const fieldRef = useRef<HTMLInputElement>(null)
  const listboxId = useId()
  const optionId = (index: number) => `${listboxId}-option-${index}`

  useEffect(() => {
    document
      .getElementById(`${listboxId}-option-${activeIndex}`)
      ?.scrollIntoView?.({ block: "nearest" })
  }, [activeIndex, listboxId])

  const pick = (event: WorkspaceEvent | undefined) => {
    if (!event) return
    onClose()
    onPick(event)
  }

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    const action = searchKeyAction(event, results.length, activeIndex, hasMore)
    if (!action) return
    event.preventDefault()
    if (action.type === "move") search.setActive(action.index)
    else if (action.type === "more") search.showMore()
    else if (action.type === "pick") pick(search.findActive())
    else onClose()
  }

  return (
    <Box
      sx={{
        display: "flex",
        flexDirection: "column",
        minHeight: 0,
        height: "100%",
      }}
    >
      <SearchFieldUI
        inputRef={fieldRef}
        label={label}
        query={search.query}
        onQueryChange={search.setQuery}
        onKeyDown={onKeyDown}
        listboxId={listboxId}
        expanded={results.length > 0}
        activeOptionId={results.length > 0 ? optionId(activeIndex) : undefined}
        phone={phone}
        onClose={onClose}
      />
      <SearchToolbarUI
        hasQuery={hasQuery}
        examsOnly={search.examsOnly}
        onToggleExamsOnly={search.toggleExamsOnly}
        status={searchStatus(results.length, hasQuery, t)}
      />
      <SearchResultsUI
        results={results}
        hasQuery={hasQuery}
        listboxId={listboxId}
        optionId={optionId}
        activeIndex={activeIndex}
        showCalendar={showCalendar}
        onHover={search.setActive}
        onPick={pick}
        hasMore={hasMore}
        onShowMore={(withKeyboard) => {
          search.showMore()
          if (withKeyboard) fieldRef.current?.focus()
        }}
      />
    </Box>
  )
}
