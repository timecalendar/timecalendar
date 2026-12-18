// The OTA reload guard:
// 1. A notification tap brings the app back to the foreground at the very
//    moment the foreground-update controller would apply a downloaded update.
//    Reloading then throws away the screen the tap is routing to, so the tap
//    marks a pending navigation and the reload waits for the next background →
//    foreground boundary instead.
// 2. Interactive journeys (onboarding / calendar import and its result screen)
//    hold in-memory draft state and routinely bounce through system permission
//    prompts, in-app browsers, or device Settings. Holding OTA reloads while
//    those screens are mounted keeps the update queued until the user leaves.
//
// Plain module state, not React state: handlers and the controller live outside
// the render cycle and must agree synchronously.

let pendingNotificationNavigation = false
let activeReloadHolds = 0

/** Called by the notification tap router before it navigates. */
export function markNotificationNavigation(): void {
  pendingNotificationNavigation = true
}

/** Whether a notification-driven navigation owns the current foreground. */
export function hasPendingNotificationNavigation(): boolean {
  return pendingNotificationNavigation
}

/**
 * Releases the notification guard. The OTA runtime calls it when the app goes
 * to the background: the user has left the screen the notification opened, so
 * the next foreground may apply the update.
 */
export function clearNotificationNavigation(): void {
  pendingNotificationNavigation = false
}

/**
 * Defers silent foreground OTA reloads while an interactive flow is active.
 * Ref-counted so overlapping screens never clear each other's hold. Returns an
 * idempotent release callback.
 */
export function holdOtaReload(): () => void {
  activeReloadHolds += 1
  let released = false
  return () => {
    if (released) return
    released = true
    activeReloadHolds = Math.max(0, activeReloadHolds - 1)
  }
}

/** Whether any mounted in-app flow is currently deferring OTA reloads. */
export function hasActiveReloadHold(): boolean {
  return activeReloadHolds > 0
}
