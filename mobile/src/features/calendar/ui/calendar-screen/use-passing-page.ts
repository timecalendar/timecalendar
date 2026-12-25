import { useState } from "react"

import type { PageIndex } from "@/features/calendar/data"

/**
 * The page the header names: the settled one, or the one a swipe in flight is
 * landing on. Fast swipes cancel each other's landing, so nothing settles until
 * the last one: a title that waited for it would keep the month the student
 * left. Any other settled page or view (`settledKey`) starts from rest.
 */
export function usePassingPage(settledKey: string, settledIndex: PageIndex) {
  const settled = { settledKey, index: settledIndex }
  const [stored, setPassing] = useState(settled)
  let passing = stored
  if (stored.settledKey !== settledKey) {
    passing = settled
    setPassing(settled)
  }
  return {
    passingIndex: passing.index,
    onPassingPage: (index: PageIndex) =>
      setPassing((current) =>
        current.index === index ? current : { ...current, index },
      ),
  }
}
