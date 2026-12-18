import { useEffect } from "react"

import { holdOtaReload } from "./reload-guard"

/**
 * Holds silent foreground OTA reloads for as long as the calling component
 * stays mounted (such as the onboarding draft provider or import-result screen).
 */
export function useHoldOtaReload(): void {
  useEffect(() => holdOtaReload(), [])
}
