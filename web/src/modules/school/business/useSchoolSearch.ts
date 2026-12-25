import Fuse from "fuse.js"
import { useMemo, useState } from "react"
import type { SchoolSummary } from "@/modules/school/types/school"

/** Fuzzy search over the directory: on the name first, the URL slug second. */
export const useSchoolSearch = (schools: SchoolSummary[]) => {
  const [searchTerm, setSearchTerm] = useState("")

  const fuse = useMemo(
    () =>
      new Fuse(schools, {
        keys: [
          { name: "name", weight: 0.7 },
          { name: "seoUrl", weight: 0.3 },
        ],
        threshold: 0.3,
        // Finds "Paris 13" at the end of a long name too, and still puts the
        // names that match near their start first.
        distance: 200,
        includeScore: true,
        minMatchCharLength: 2,
      }),
    [schools],
  )

  const filteredSchools = useMemo(() => {
    if (!searchTerm.trim()) return schools
    return fuse.search(searchTerm).map((result) => result.item)
  }, [schools, searchTerm, fuse])

  return {
    searchTerm,
    setSearchTerm,
    resetSearch: () => setSearchTerm(""),
    filteredSchools,
  }
}
