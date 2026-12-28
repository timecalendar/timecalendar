import * as Haptics from "expo-haptics"
import { Platform } from "react-native"

// Subtle native feedback for committed actions (a valid QR scan, a saved or
// deleted personal event, a checklist toggle, a confirmed destructive action)
// and for a finger that slides across choices. Elsewhere, do what the platform
// does: a tap that its own controls keep silent stays silent.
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
  /**
   * Android: a finger sliding across choices reached the next one. The tick the
   * system has for it came with Android 14; before, the tick of its clock dial.
   */
  segmentTick: () =>
    fire(() =>
      Haptics.performAndroidHapticsAsync(
        Number(Platform.Version) >= 34
          ? Haptics.AndroidHaptics.Segment_Tick
          : Haptics.AndroidHaptics.Clock_Tick,
      ),
    ),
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
