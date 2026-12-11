import Fuse from "fuse.js"
import { useMemo } from "react"
import { useSchoolOptionsQuery } from "../../data/queries/calendars"
import type { SchoolOption } from "../../types"
import { SchoolListUI } from "./SchoolListUI"

const MAX_RESULTS = 40

/** The schools matching `query` (fuzzy), or all of them by name. */
export function SchoolResults({
  query,
  onPick,
}: {
  query: string
  onPick: (school: SchoolOption) => void
}) {
  const { data: schools } = useSchoolOptionsQuery()
  const fuse = useMemo(
    () =>
      new Fuse(schools, {
        keys: ["name", "code"],
        threshold: 0.35,
        ignoreLocation: true,
      }),
    [schools],
  )
  const results = useMemo(() => {
    const needle = query.trim()
    const list = needle
      ? fuse.search(needle).map((result) => result.item)
      : [...schools].sort((a, b) => a.name.localeCompare(b.name, "fr"))
    return list.slice(0, MAX_RESULTS)
  }, [fuse, query, schools])

  return <SchoolListUI schools={results} onPick={onPick} />
}
