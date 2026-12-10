// The OTA reload guard: a notification tap brings the app back to the
// foreground at the very moment the foreground-update controller would apply a
// downloaded update. Reloading then throws away the screen the tap is routing
// to, so the tap marks a pending navigation and the reload waits for the next
// background → foreground boundary instead.
//
// A plain module flag, not React state: the tap handler and the controller live
// outside the render cycle and must agree synchronously.

let pendingNotificationNavigation = false

/** Called by the notification tap router before it navigates. */
export function markNotificationNavigation(): void {
  pendingNotificationNavigation = true
}

/** Whether a notification-driven navigation owns the current foreground. */
export function hasPendingNotificationNavigation(): boolean {
  return pendingNotificationNavigation
}

/**
 * Releases the guard. The OTA runtime calls it when the app goes to the
 * background: the user has left the screen the notification opened, so the
 * next foreground may apply the update.
 */
export function clearNotificationNavigation(): void {
  pendingNotificationNavigation = false
}
