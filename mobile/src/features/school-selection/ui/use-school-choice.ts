import { router } from "expo-router"
import { useEffect, useRef } from "react"

import { useImportDraft } from "@/features/onboarding"
import type { SchoolListItem } from "@/features/school-selection/data"

import { useStartImport } from "./use-start-import"

/**
 * What a choice on the school list starts. With `missingSubscription`, the new link takes
 * the place of a calendar that is already here: the guide of its school opens at once,
 * and it keeps its name. Going back shows the list, for a student who changed school:
 * another school than its own is then a new calendar, and the first one stays.
 */
export function useSchoolChoice({
  missingSubscription,
  schoolId,
  schools,
}: {
  missingSubscription: string | undefined
  schoolId: string | undefined
  schools: readonly SchoolListItem[]
}) {
  const { setMissingSubscriptionId } = useImportDraft()
  const startImport = useStartImport()
  const opened = useRef<string>(undefined)
  const own = schools.find(({ id }) => id === schoolId)

  useEffect(() => {
    if (missingSubscription) setMissingSubscriptionId(missingSubscription)
  }, [missingSubscription, setMissingSubscriptionId])
  useEffect(() => {
    if (!own || opened.current === own.id) return
    opened.current = own.id
    startImport(own, { hasName: true })
  }, [own, startImport])

  /** Whether the link still replaces the calendar, after this choice. */
  const choose = (school?: SchoolListItem): boolean => {
    if (!missingSubscription) return false
    const isReplaced = !own || own.id === school?.id
    setMissingSubscriptionId(isReplaced ? missingSubscription : undefined)
    return isReplaced
  }
  return {
    chooseSchool: (school: SchoolListItem) =>
      startImport(school, { hasName: choose(school) }),
    chooseUnlisted: () => {
      choose()
      // The unlisted-institution step (TIM-391): jumping straight to the URL route
      // used to drop the institution entirely, so an unlisted import reached
      // support with no way to place it.
      router.push("/onboarding/institution-name")
    },
  }
}
