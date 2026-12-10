import { Redirect, usePathname } from "expo-router"
import type { PropsWithChildren } from "react"
import { useEffect, useState } from "react"

import { isLegacyMigrationPending } from "@/features/legacy-migration/data/runtime"
import {
  mayOfferFirstLaunchOnboarding,
  readFirstLaunchFlags,
} from "@/features/onboarding/store"
import { getStartupTab } from "@/storage/migration-participants"

// A cold start on "/" honours a "calendar" startup preference, unless
// first-launch onboarding may still be pushed this launch: that gate only
// presents from "/", so redirecting first would silently skip onboarding for a
// migrated student with no calendars (G7-#2). They land Home, see onboarding,
// and the preference applies from the next launch.
function shouldRedirectToCalendar(pathname: string): boolean {
  if (pathname !== "/" || getStartupTab() !== "calendar") return false
  return !mayOfferFirstLaunchOnboarding({
    ...readFirstLaunchFlags(),
    migrationPending: isLegacyMigrationPending(),
  })
}

export function StartupTabsGate({ children }: PropsWithChildren) {
  const pathname = usePathname()
  const [pending, setPending] = useState(() =>
    shouldRedirectToCalendar(pathname),
  )
  useEffect(() => {
    if (pending && pathname !== "/") queueMicrotask(() => setPending(false))
  }, [pathname, pending])
  if (pending && pathname === "/") return <Redirect href="/calendar" />
  return <>{children}</>
}
