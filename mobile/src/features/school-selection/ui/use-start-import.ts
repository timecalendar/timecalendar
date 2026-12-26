import { router } from "expo-router"

import { decideIntranetUrl, useImportDraft } from "@/features/onboarding"
import type { SchoolListItem } from "@/features/school-selection/data"

/**
 * Starts the import journey of a school (TIM-391), not the group step: `groups`
 * persists a selection and dismisses WITHOUT creating a calendar, a dead end. It
 * keeps its route and stays deep-linkable; deleting it is a separate cleanup
 * (design D10).
 */
export function useStartImport() {
  const { setListedInstitution, setCalendarName } = useImportDraft()
  return (
    school: SchoolListItem,
    /** `hasName`: the calendar is already here, and keeps its name. */
    { hasName = false }: { hasName?: boolean } = {},
  ) => {
    setListedInstitution(school)
    if (school.exportGuide.requireProgramme && !hasName) {
      router.push("/onboarding/programme")
      return
    }
    setCalendarName("")
    if (school.exportGuide.requireConnect) {
      const intranet = decideIntranetUrl(school.intranetUrl)
      if (intranet.kind === "safe") {
        router.push("/onboarding/connect")
        return
      }
    }
    router.push("/onboarding/export-guide/0")
  }
}
