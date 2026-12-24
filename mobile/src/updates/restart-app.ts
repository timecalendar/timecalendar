import { reloadAppAsync } from "expo"
import * as Updates from "expo-updates"

/** Starts the JavaScript of the app again. What it was doing is lost. */
export function restartApp(reason: string): Promise<void> {
  return Updates.isEnabled ? Updates.reloadAsync() : reloadAppAsync(reason)
}
