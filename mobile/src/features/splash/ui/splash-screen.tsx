import { hideAsync, preventAutoHideAsync, setOptions } from "expo-splash-screen"
import { useEffect } from "react"

import { consumeReduceMotionPreference } from "./reduce-motion"
import { useAppReady } from "./use-app-ready"

// Keep the native splash (the logo on white or black, app.config.ts) up until
// the startup gates settle. Called in the global scope without awaiting per the
// SDK guidance — inside a component/effect it can run after the native splash
// hid. Importing `./reduce-motion` above also kicks off the native
// reduced-motion read in parallel so hiding does not wait on a fresh round-trip.
void preventAutoHideAsync()

// Native fade-out when motion is allowed (iOS honors `fade`; Android ignores it
// and uses the system exit). Reduced motion drops the animation entirely.
export const SPLASH_FADE_MS = 250

async function hideNativeSplash(): Promise<void> {
  const reduceMotion = await consumeReduceMotionPreference()
  setOptions(
    reduceMotion
      ? { duration: 0, fade: false }
      : { duration: SPLASH_FADE_MS, fade: true },
  )
  await hideAsync().catch(() => undefined)
}

/**
 * Releases the native splash once startup is ready. The root layout mounts it
 * below the bootstrap gates (schema, environment recovery, legacy migration),
 * so mounting already means those prerequisites settled. It renders nothing:
 * the native splash hands off straight to the app, with no JS overlay to flash
 * or swallow touches.
 */
export function SplashScreen() {
  const ready = useAppReady()

  useEffect(() => {
    // Not cancelled on unmount: hiding is global and idempotent, and an
    // abandoned read would otherwise hold the native splash forever.
    if (ready) void hideNativeSplash()
  }, [ready])

  return null
}
