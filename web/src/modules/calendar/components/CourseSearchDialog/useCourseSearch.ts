import { useDeferredValue, useMemo, useState } from "react"
import {
  createEventSearch,
  SEARCH_RESULT_LIMIT,
} from "../../business/searchEvents"
import type { WorkspaceEvent } from "../../types"

const isExam = (event: WorkspaceEvent) =>
  event.examResolution ? event.examResolution.isExam : event.type === "exam"

/** The palette's query, exam filter, ranked results and active option. */
export function useCourseSearch(
  events: readonly WorkspaceEvent[],
  now: Date,
  readExams?: () => readonly WorkspaceEvent[],
) {
  const [query, setQueryState] = useState("")
  const [examsOnly, setExamsOnly] = useState(false)
  const [active, setActive] = useState(0)
  /** How many times the student asked for more results. */
  const [asked, setAsked] = useState(0)
  const deferredQuery = useDeferredValue(query)

  const filteredEvents = useMemo(
    () => (examsOnly ? (readExams?.() ?? events).filter(isExam) : events),
    [events, readExams, examsOnly],
  )
  const search = useMemo(
    () => createEventSearch(filteredEvents),
    [filteredEvents],
  )
  const { first, rest } = useMemo(
    () => search(deferredQuery, now),
    [search, deferredQuery, now],
  )
  const added = asked * SEARCH_RESULT_LIMIT
  const results = useMemo(
    () => [...first, ...rest.slice(0, added)],
    [first, rest, added],
  )

  const startAgain = () => {
    setActive(0)
    setAsked(0)
  }

  const activeIndex = Math.min(active, Math.max(results.length - 1, 0))

  return {
    query,
    setQuery: (value: string) => {
      setQueryState(value)
      startAgain()
    },
    examsOnly,
    toggleExamsOnly: () => {
      setExamsOnly((value) => !value)
      startAgain()
    },
    results,
    activeIndex,
    /** What Enter picks: the results on screen can be those of a shorter query. */
    findActive: () =>
      (query === deferredQuery ? results : search(query, now).first)[
        activeIndex
      ],
    setActive,
    hasMore: added < rest.length,
    /** Adds results at the end; the first of them becomes the active one. */
    showMore: () => {
      setAsked((value) => value + 1)
      setActive(results.length)
    },
    hasQuery: deferredQuery.trim().length > 0,
  }
}
