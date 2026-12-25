import { useState } from "react"

import type { PageIndex } from "@/features/calendar/data"

/**
 * The page the header names: the settled one, or the one a swipe in flight is
 * landing on. Fast swipes cancel each other's landing, so nothing settles until
 * the last one: a title that waited for it would keep the month the student
 * left. A settled page the pager did not report (Today, a link to a date) and
 * another view or mode (`viewKey`) start from rest.
 */
export function usePassingPage(viewKey: string, settledIndex: PageIndex) {
  const atRest = { viewKey, settled: settledIndex, passing: settledIndex }
  const [stored, setStored] = useState(atRest)
  let page = stored
  if (stored.viewKey !== viewKey || stored.settled !== settledIndex) {
    page = atRest
    setStored(atRest)
  }
  return {
    passingIndex: page.passing,
    onPassingPage: (index: PageIndex) =>
      setStored((current) =>
        current.passing === index ? current : { ...current, passing: index },
      ),
    /**
     * The pager settled on `index`. Recorded here, not read back from the next
     * render: a new swipe can report its page before that render, and must not
     * be mistaken for one of the page before.
     */
    onSettledPage: (index: PageIndex) =>
      setStored((current) =>
        current.settled === index && current.passing === index
          ? current
          : { ...current, settled: index, passing: index },
      ),
  }
}
