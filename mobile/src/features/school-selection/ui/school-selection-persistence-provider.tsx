import { IsRestoringProvider, useQueryClient } from "@tanstack/react-query"
import { type ReactNode, useEffect, useState } from "react"

import {
  hasRestoredSchoolSelectionCache,
  restoreSchoolSelectionCache,
  subscribeSchoolSelectionCache,
} from "@/features/school-selection/data"

/**
 * Lazily restores and persists the schools/groups TanStack Query cache only
 * while onboarding is mounted, keeping onboarded cold starts free of the
 * synchronous MMKV parse and root `isRestoring` re-render.
 */
export function SchoolSelectionPersistenceProvider({
  children,
}: {
  children: ReactNode
}) {
  const queryClient = useQueryClient()
  const [isRestoring, setIsRestoring] = useState(
    () => !hasRestoredSchoolSelectionCache(queryClient),
  )

  useEffect(() => {
    let cancelled = false
    let unsubscribe: (() => void) | undefined

    if (hasRestoredSchoolSelectionCache(queryClient)) {
      unsubscribe = subscribeSchoolSelectionCache(queryClient)
    } else {
      void restoreSchoolSelectionCache(queryClient).then(() => {
        if (cancelled) return
        setIsRestoring(false)
        unsubscribe = subscribeSchoolSelectionCache(queryClient)
      })
    }

    return () => {
      cancelled = true
      unsubscribe?.()
    }
  }, [queryClient])

  return (
    <IsRestoringProvider value={isRestoring}>{children}</IsRestoringProvider>
  )
}
