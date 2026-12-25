import { router } from "expo-router"

import type { AddOutcome } from "@/features/calendar-sources/data"

// What a SUCCESSFUL import does with the navigation stack, shared by the QR and
// iCal-URL screens (G3-C7).
//
// The result screen is a sibling of the whole onboarding Stack in the root
// Stack. REPLACE swaps the root entry currently showing the journey (the nested
// onboarding Stack, or a directly deep-linked qr-scan / ical-url) for the result
// screen, so the spent journey is gone rather than parked underneath: Back from
// the result can never land on a scanner frozen in its "completed" phase or on
// the manual-import step with a draft that was already used.
export function showImportResult(result: AddOutcome): void {
  router.replace({
    pathname: "/calendar-import-result",
    params:
      result.outcome === "added"
        ? { calendar: result.calendarId }
        : { outcome: result.outcome },
  })
}
