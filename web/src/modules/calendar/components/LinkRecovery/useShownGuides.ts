import {
  guidesAfter,
  type LinkGuide,
} from "@timecalendar/client-core/import-recovery"
import { useState } from "react"
import { type FailedImport, planOf } from "./failedImport"

/** The guides in the step. What the student picked can outlive the next failure. */
export function useShownGuides(failed: FailedImport) {
  const [shown, setShown] = useState({ failed, guides: planOf(failed).guides })
  if (shown.failed !== failed)
    setShown({
      failed,
      guides: guidesAfter(
        shown.guides,
        failed.failure,
        failed.pasted.assistant,
      ),
    })
  return {
    guides: shown.guides,
    onGuides: (guides: readonly LinkGuide[]) => setShown({ failed, guides }),
  }
}
