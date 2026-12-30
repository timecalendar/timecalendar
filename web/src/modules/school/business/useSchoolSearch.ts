import Fuse from "fuse.js"
import { useMemo, useState } from "react"
import type { SchoolSummary } from "@/modules/school/types/school"

/** Fuzzy search over the directory: on the name first, the URL slug second. */
export const useSchoolSearch = (schools: SchoolSummary[]) => {
  const [searchTerm, setSearchTerm] = useState("")
  const trimmed = searchTerm.trim()
  const hasQuery = trimmed.length > 0

  // Instantiate Fuse lazily so SSR and initial directory renders pay nothing.
  const fuse = useMemo(
    () =>
      hasQuery
        ? new Fuse(schools, {
            keys: [
              { name: "name", weight: 0.7 },
              { name: "seoUrl", weight: 0.3 },
            ],
            threshold: 0.3,
            includeScore: true,
            minMatchCharLength: 2,
          })
        : null,
    [schools, hasQuery],
  )

  const filteredSchools = useMemo(() => {
    if (!fuse) return schools
    return fuse.search(trimmed).map((result) => result.item)
  }, [schools, trimmed, fuse])

  return {
    searchTerm,
    setSearchTerm,
    resetSearch: () => setSearchTerm(""),
    filteredSchools,
  }
}
