import {
  guidesAfter,
  type LinkGuide,
  planRecovery,
} from "@timecalendar/client-core/import-recovery"
import { useState } from "react"

import type { FailedImport } from "@/features/calendar-sources/data"

/** The guides in the step. What the student picked can outlive the next failure. */
export function useShownGuides(failed: FailedImport, assistant: string | null) {
  const [shown, setShown] = useState({
    failed,
    guides: planRecovery(failed.failure, { assistant }).guides,
  })
  if (shown.failed !== failed)
    setShown({
      failed,
      guides: guidesAfter(shown.guides, failed.failure, assistant),
    })
  return {
    guides: shown.guides,
    onGuides: (guides: readonly LinkGuide[]) => setShown({ failed, guides }),
  }
}
