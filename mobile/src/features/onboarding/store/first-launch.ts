import { getBoolean, setBoolean, STORAGE_KEYS } from "@/storage"
import { isMigrationOnboardingSuppressed } from "@/storage/migration-participants"

// The first-launch onboarding decision (G3-C1). A fresh install starts on the
// tabs like every launch; this decides whether the welcome journey is pushed
// over them once.
//
// "Handled" is the one persisted bit: set when the student leaves the
// onboarding Stack by any path (import, Back, swipe) and when they are seen to
// hold a calendar. It is what keeps the gate from becoming a redirect loop for
// someone who skipped onboarding on purpose or later deleted their last
// calendar — Home's empty state offers the import path from then on. Process
// death mid-journey leaves it unset, so the next launch offers onboarding again.
export function isFirstLaunchOnboardingHandled(): boolean {
  return getBoolean(STORAGE_KEYS.firstLaunchOnboardingHandled) === true
}

export function markFirstLaunchOnboardingHandled(): void {
  if (!isFirstLaunchOnboardingHandled()) {
    setBoolean(STORAGE_KEYS.firstLaunchOnboardingHandled, true)
  }
}

export type FirstLaunchOnboardingDecision =
  | "wait" // user_calendars has not resolved its first read yet
  | "present" // fresh install: push the welcome journey
  | "holds-calendars" // record handled, never present
  | "skip"

// Whether this launch may still push the first-launch journey, judged on the
// persisted flags alone (the calendar count resolves later). The startup-tab
// redirect reads it: landing a "calendar" startup preference off "/" before
// the onboarding gate decides would make that gate skip (G7-#2).
export function mayOfferFirstLaunchOnboarding(input: {
  handled: boolean
  migrationSuppressed: boolean
  migrationPending: boolean
}): boolean {
  return !input.handled && !input.migrationSuppressed && !input.migrationPending
}

export function decideFirstLaunchOnboarding(input: {
  calendarsReady: boolean
  calendarCount: number
  pathname: string
  handled: boolean
  migrationSuppressed: boolean
  /** A v3 migration still retrying: its calendars may land on a later launch. */
  migrationPending: boolean
}): FirstLaunchOnboardingDecision {
  if (!mayOfferFirstLaunchOnboarding(input)) return "skip"
  if (!input.calendarsReady) return "wait"
  if (input.calendarCount > 0) return "holds-calendars"
  // Only the default cold start lands on "/". A deep link (a personal-event
  // form, a shared route) is an explicit destination the gate must not hijack.
  return input.pathname === "/" ? "present" : "skip"
}

// Settled Phase-09 migrations already suppress onboarding: a migrated Flutter
// student is never shown the journey, even with zero imported calendars.
export function readFirstLaunchFlags(): {
  handled: boolean
  migrationSuppressed: boolean
} {
  return {
    handled: isFirstLaunchOnboardingHandled(),
    migrationSuppressed: isMigrationOnboardingSuppressed(),
  }
}
