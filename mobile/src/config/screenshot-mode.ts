import { isDevVariant } from "@/config/variant"
import { getString, remove, setString, STORAGE_KEYS } from "@/storage"

/**
 * Dev-only deterministic clock override used by the reproducible screenshot
 * showcase (`timecalendar-dev://dev-screenshot`). Always inert in production
 * builds (`isDevVariant() === false`).
 */
export function getScreenshotClockOverride(): Date | undefined {
  if (!isDevVariant()) return undefined
  const raw = getString(STORAGE_KEYS.devScreenshotNowIso)
  if (raw === undefined) return undefined
  const parsed = new Date(raw)
  return Number.isFinite(parsed.getTime()) ? parsed : undefined
}

export function setScreenshotClockOverride(iso: string | null): void {
  if (!isDevVariant()) return
  if (iso === null) {
    remove(STORAGE_KEYS.devScreenshotNowIso)
    return
  }
  const parsed = new Date(iso)
  if (!Number.isFinite(parsed.getTime())) {
    throw new RangeError(`Invalid screenshot clock ISO timestamp: ${iso}`)
  }
  setString(STORAGE_KEYS.devScreenshotNowIso, parsed.toISOString())
}

export function isScreenshotDemoActive(): boolean {
  return getScreenshotClockOverride() !== undefined
}
