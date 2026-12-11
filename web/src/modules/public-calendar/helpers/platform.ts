import {
  APP_STORE_URL,
  GOOGLE_PLAY_URL,
} from "@/modules/home/components/AppCTAs"

export type MobilePlatform = "ios" | "android"

/** The phone or tablet OS of a user agent; null on desktop. */
export function detectMobilePlatform(
  userAgent: string,
  maxTouchPoints = 0,
): MobilePlatform | null {
  if (/Android/i.test(userAgent)) return "android"
  if (/iPhone|iPad|iPod/i.test(userAgent)) return "ios"
  // iPadOS presents itself as a Mac with a touch screen.
  if (/Macintosh/i.test(userAgent) && maxTouchPoints > 1) return "ios"
  return null
}

export const storeUrl = (platform: MobilePlatform) =>
  platform === "ios" ? APP_STORE_URL : GOOGLE_PLAY_URL

/** Opens the installed app; no token is passed, the app has no import link. */
export const APP_DEEP_LINK = "timecalendar://"

/** How long the page waits for the app before sending to the store. */
export const DEEP_LINK_FALLBACK_MS = 1500

/**
 * Tries the app's custom scheme and, if the page is still in front after
 * `DEEP_LINK_FALLBACK_MS` (no app took over), opens the store listing.
 */
export function openAppOrStore(
  platform: MobilePlatform,
  win: Window = window,
): () => void {
  let left = false
  const onHide = () => {
    if (win.document.visibilityState === "hidden") left = true
  }
  const onPageHide = () => {
    left = true
  }
  win.document.addEventListener("visibilitychange", onHide)
  win.addEventListener("pagehide", onPageHide)
  const cleanup = () => {
    win.clearTimeout(timer)
    win.document.removeEventListener("visibilitychange", onHide)
    win.removeEventListener("pagehide", onPageHide)
  }
  const timer = win.setTimeout(() => {
    const stillHere = !left && win.document.visibilityState === "visible"
    cleanup()
    if (stillHere) win.location.href = storeUrl(platform)
  }, DEEP_LINK_FALLBACK_MS)
  win.location.href = APP_DEEP_LINK
  return cleanup
}
