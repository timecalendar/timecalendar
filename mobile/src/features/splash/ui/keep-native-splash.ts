import { preventAutoHideAsync } from "expo-splash-screen"

// Keep the native splash (the logo on white or black, app.config.ts) up until
// the startup gates settle. Called in the global scope without awaiting per the
// SDK guidance — inside a component/effect it can run after the native splash
// hid. Exported so the root layout can invoke it at module load time even with
// Metro inlineRequires enabled.
let splashHeld = false

export function keepNativeSplash(): void {
  if (splashHeld) return
  splashHeld = true
  void preventAutoHideAsync()
}
