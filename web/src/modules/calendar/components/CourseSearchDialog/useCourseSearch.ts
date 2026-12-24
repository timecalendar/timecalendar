import { useDeferredValue, useMemo, useState } from "react"
import { createEventSearch } from "../../business/searchEvents"
import type { WorkspaceEvent } from "../../types"

const isExam = (event: WorkspaceEvent) =>
  event.examResolution ? event.examResolution.isExam : event.type === "exam"

/** The palette's query, exam filter, ranked results and active option. */
export function useCourseSearch(events: readonly WorkspaceEvent[], now: Date) {
  const [query, setQueryState] = useState("")
  const [examsOnly, setExamsOnly] = useState(false)
  const [active, setActive] = useState(0)
  const deferredQuery = useDeferredValue(query)

  const filteredEvents = useMemo(
    () => (examsOnly ? events.filter(isExam) : events),
    [events, examsOnly],
  )
  const search = useMemo(
    () => createEventSearch(filteredEvents),
    [filteredEvents],
  )
  const results = useMemo(
    () => search(deferredQuery, now),
    [search, deferredQuery, now],
  )

  const activeIndex = Math.min(active, Math.max(results.length - 1, 0))

  return {
    query,
    setQuery: (value: string) => {
      setQueryState(value)
      setActive(0)
    },
    examsOnly,
    toggleExamsOnly: () => {
      setExamsOnly((value) => !value)
      setActive(0)
    },
    results,
    activeIndex,
    /** What Enter picks: the results on screen can be those of a shorter query. */
    findActive: () =>
      (query === deferredQuery ? results : search(query, now))[activeIndex],
    setActive,
    hasQuery: deferredQuery.trim().length > 0,
  }
}
