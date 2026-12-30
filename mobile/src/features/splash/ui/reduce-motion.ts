import { AccessibilityInfo } from "react-native"

function readReduceMotion(): Promise<boolean> {
  // A rejected read must still release the splash; unknown means no motion.
  return AccessibilityInfo.isReduceMotionEnabled().catch(() => true)
}

// Kick off the native bridge read at module load (in parallel with
// preventAutoHideAsync) so hiding does not wait on a fresh round-trip once
// startup settles.
let prefetchedReduceMotion: Promise<boolean> | null = readReduceMotion()

export function consumeReduceMotionPreference(): Promise<boolean> {
  const pending = prefetchedReduceMotion
  prefetchedReduceMotion = null
  return pending ?? readReduceMotion()
}

/** Clears the module-load prefetch so isolated unit tests can stub per case. */
export function resetReduceMotionPrefetchForTests(): void {
  prefetchedReduceMotion = null
}

/** Re-runs the module-load prefetch to test eager consumption in SplashScreen. */
export function startReduceMotionPrefetchForTests(): void {
  prefetchedReduceMotion = readReduceMotion()
}
