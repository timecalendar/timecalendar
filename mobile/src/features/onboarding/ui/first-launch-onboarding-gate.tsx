import { router, usePathname } from "expo-router"
import { useEffect, useState } from "react"

import { useUserCalendarsSnapshot } from "@/features/calendar-sources/data"
import { isLegacyMigrationPending } from "@/features/legacy-migration"
import {
  decideFirstLaunchOnboarding,
  markFirstLaunchOnboardingHandled,
  readFirstLaunchFlags,
} from "@/features/onboarding/store"

// Mounted inside the tabs layout, so it runs after both startup BootstrapGates
// (schema + legacy migration) have settled and never over the onboarding Stack
// itself. Returning users have `firstLaunchOnboardingHandled` set in MMKV, so
// the outer gate skips mounting the `user_calendars` live query completely; for
// fresh launches the inner gate decides once per process (G3-C1) and unmounts
// its subscription as soon as it settles. Pushing — not redirecting — keeps the
// tabs underneath, so leaving the journey lands Home.
export function FirstLaunchOnboardingGate() {
  const [settled, setSettled] = useState(() => {
    const flags = readFirstLaunchFlags()
    return flags.handled || flags.migrationSuppressed
  })
  if (settled) return null
  return <PendingFirstLaunchOnboardingGate onSettled={() => setSettled(true)} />
}

function PendingFirstLaunchOnboardingGate({
  onSettled,
}: {
  onSettled: () => void
}) {
  const pathname = usePathname()
  const { calendars, ready, error } = useUserCalendarsSnapshot()
  // A failed read settles the snapshot with no calendars; that is not a device
  // holding nothing, so it never presents onboarding.
  const calendarsReady = ready && error === undefined
  const calendarCount = calendars.length

  useEffect(() => {
    const decision = decideFirstLaunchOnboarding({
      calendarsReady,
      calendarCount,
      pathname,
      ...readFirstLaunchFlags(),
      migrationPending: isLegacyMigrationPending(),
    })
    if (decision === "wait") return
    onSettled()
    if (decision === "holds-calendars") markFirstLaunchOnboardingHandled()
    else if (decision === "present") router.push("/onboarding")
  }, [calendarCount, calendarsReady, onSettled, pathname])

  return null
}

// Called by the onboarding Stack layout: leaving the Stack, by any path, means
// the student has been through (or deliberately out of) first-launch onboarding.
export function useMarkFirstLaunchOnboardingHandledOnLeave(): void {
  useEffect(() => () => markFirstLaunchOnboardingHandled(), [])
}
