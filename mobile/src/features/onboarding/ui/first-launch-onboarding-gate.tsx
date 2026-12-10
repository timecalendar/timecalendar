import { router, usePathname } from "expo-router"
import { useEffect, useRef } from "react"

import { useUserCalendarsSnapshot } from "@/features/calendar-sources/data"
import { isLegacyMigrationPending } from "@/features/legacy-migration"
import {
  decideFirstLaunchOnboarding,
  markFirstLaunchOnboardingHandled,
  readFirstLaunchFlags,
} from "@/features/onboarding/store"

// Mounted inside the tabs layout, so it runs after both startup BootstrapGates
// (schema + legacy migration) have settled and never over the onboarding Stack
// itself. It waits for user_calendars' first live read, then decides once per
// process (G3-C1). Pushing — not redirecting — keeps the tabs underneath, so
// leaving the journey (Back, swipe, or the import result's finish) lands Home.
export function FirstLaunchOnboardingGate() {
  const pathname = usePathname()
  const { calendars, ready } = useUserCalendarsSnapshot()
  const decided = useRef(false)
  const calendarCount = calendars.length

  useEffect(() => {
    if (decided.current) return
    const decision = decideFirstLaunchOnboarding({
      calendarsReady: ready,
      calendarCount,
      pathname,
      ...readFirstLaunchFlags(),
      migrationPending: isLegacyMigrationPending(),
    })
    if (decision === "wait") return
    decided.current = true
    if (decision === "holds-calendars") markFirstLaunchOnboardingHandled()
    else if (decision === "present") router.push("/onboarding")
  }, [calendarCount, pathname, ready])

  return null
}

// Called by the onboarding Stack layout: leaving the Stack, by any path, means
// the student has been through (or deliberately out of) first-launch onboarding.
export function useMarkFirstLaunchOnboardingHandledOnLeave(): void {
  useEffect(() => () => markFirstLaunchOnboardingHandled(), [])
}
