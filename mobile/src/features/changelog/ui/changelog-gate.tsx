import { router, useIsFocused } from "expo-router"
import { useEffect, useRef } from "react"

import { CHANGELOG_VERSION } from "@/features/changelog/data"
import {
  decideChangelogGate,
  getChangelogSeenVersion,
  setChangelogSeenVersion,
} from "@/features/changelog/store"
import { isLegacyMigrationPending } from "@/features/legacy-migration"
import { hasPendingNotificationNavigation } from "@/updates/reload-guard"

// The cold-start notification tap resolves asynchronously after the tabs mount
// and navigates on its own. Waiting this long before presenting lets that tap
// claim the foreground first, so the sheet never lands on top of (or under) the
// screen the notification opened.
export const CHANGELOG_PRESENT_DELAY_MS = 750

/**
 * Presents what's new once, only while the tabs are the visible screen and no
 * notification navigation owns the foreground (G3-Mo3). A cold-start deep link
 * opens its own screen above the tabs, so the tabs are not focused and the
 * gate waits; it presents when the student comes back to the tabs. A
 * notification-driven foreground defers it to a later launch.
 *
 * A v3 migration still retrying a transient failure (G7-#1) has not written
 * the student's Flutter `current_version` yet. Seeding the current version now
 * would make the retried import hit a native conflict and drop the migrated
 * value, so the v4 what's new would never show: the gate stands down for this
 * launch, exactly like first-launch onboarding.
 */
export function ChangelogGate() {
  const isFocused = useIsFocused()
  const settled = useRef(false)

  useEffect(() => {
    if (settled.current || !isFocused) return
    if (isLegacyMigrationPending()) {
      settled.current = true
      return
    }

    const decision = decideChangelogGate(getChangelogSeenVersion())
    if (decision.kind === "seedCurrent") {
      settled.current = true
      setChangelogSeenVersion(CHANGELOG_VERSION)
      return
    }
    if (decision.kind !== "present") {
      settled.current = true
      return
    }

    // Losing focus re-runs this effect, whose cleanup cancels the timer.
    const timer = setTimeout(() => {
      if (settled.current) return
      if (hasPendingNotificationNavigation()) return
      settled.current = true
      router.push("/changelog-sheet")
    }, CHANGELOG_PRESENT_DELAY_MS)
    return () => clearTimeout(timer)
  }, [isFocused])

  return null
}
