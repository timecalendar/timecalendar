import * as Haptics from "expo-haptics"

// Subtle native feedback for a handful of committed actions (a valid QR scan,
// a saved or deleted personal event, a checklist toggle, a confirmed
// destructive action) — never on navigation or plain taps, so it stays a
// signal rather than noise.
//
// Haptics are best-effort: the simulator, devices without a vibration motor,
// iOS Low Power Mode and the OS "System Haptics" switch all make the native
// call reject or no-op. Feedback must never surface an error or block the
// action it decorates, so every call is fire-and-forget with failures dropped.
function fire(play: () => Promise<void>): void {
  try {
    void play().catch(() => undefined)
  } catch {
    // A missing native module throws synchronously; same contract.
  }
}

export const haptics = {
  /** A discrete state change, e.g. ticking a checkbox. */
  selection: () => fire(() => Haptics.selectionAsync()),
  /** A committed action completed, e.g. an event saved. */
  success: () =>
    fire(() =>
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success),
    ),
  /** A light physical tick, e.g. a swipe action arming. */
  impactLight: () =>
    fire(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)),
  /** A firmer physical tick, e.g. a swipe action committing. */
  impactMedium: () =>
    fire(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)),
  /** An action failed, e.g. a save rejected by the server. */
  error: () =>
    fire(() =>
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error),
    ),
  /** The user confirmed something destructive. */
  warning: () =>
    fire(() =>
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning),
    ),
} as const
