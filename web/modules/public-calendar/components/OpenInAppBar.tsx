"use client"

import { Smartphone, X } from "lucide-react"
import Image from "next/image"
import { useRef, useState } from "react"
import {
  type Platform,
  usePlatform,
} from "@/modules/public-calendar/hooks/usePlatform.ts"

export const APP_STORE_URL =
  "https://apps.apple.com/app/timecalendar/id1479613630?l=fr"
export const PLAY_STORE_URL =
  "https://play.google.com/store/apps/details?id=fr.samuelprak.timecalendar"
const APP_SCHEME_URL = "timecalendar://"
/** If the page is still visible this long after the deep link, go to the store. */
const STORE_FALLBACK_DELAY_MS = 1_500

const storeUrl = (platform: Platform) =>
  platform === "android" ? PLAY_STORE_URL : APP_STORE_URL

/**
 * "Ouvrir dans TimeCalendar" call to action for classmates opening a shared
 * link. On a phone it tries the app's URL scheme and falls back to the store
 * when the app is not installed; on desktop it links to both stores.
 */
export function OpenInAppBar() {
  const platform = usePlatform()
  const [dismissed, setDismissed] = useState(false)
  const fallbackTimer = useRef<number | null>(null)

  if (dismissed) return null

  const openApp = () => {
    if (fallbackTimer.current !== null) {
      window.clearTimeout(fallbackTimer.current)
    }
    const cancelFallback = () => {
      if (document.visibilityState === "hidden" && fallbackTimer.current) {
        window.clearTimeout(fallbackTimer.current)
        fallbackTimer.current = null
      }
    }
    document.addEventListener("visibilitychange", cancelFallback, {
      once: true,
    })
    fallbackTimer.current = window.setTimeout(() => {
      fallbackTimer.current = null
      document.removeEventListener("visibilitychange", cancelFallback)
      if (document.visibilityState === "visible") {
        window.location.href = storeUrl(platform)
      }
    }, STORE_FALLBACK_DELAY_MS)
    window.location.href = APP_SCHEME_URL
  }

  const isMobile = platform !== "desktop"

  return (
    <aside
      className="fixed inset-x-0 bottom-0 z-40 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:pointer-events-none md:px-6 md:pb-6"
      aria-label="Application TimeCalendar"
    >
      <div className="mx-auto flex max-w-xl items-center gap-3 rounded-3xl bg-gray-900/95 p-3 pr-2 text-white shadow-2xl shadow-black/20 backdrop-blur-md md:pointer-events-auto md:mr-0 md:ml-auto md:max-w-xl">
        <Image
          src="/assets/images/logo.png"
          alt=""
          width={44}
          height={44}
          className="size-11 shrink-0 rounded-2xl"
        />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">
            TimeCalendar sur mobile
          </p>
          <p className="truncate text-xs text-white/60">
            Votre emploi du temps, toujours à jour
          </p>
        </div>
        {isMobile ? (
          <button
            type="button"
            onClick={openApp}
            className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-brand-dark px-3.5 text-sm font-semibold text-white transition hover:bg-brand-darker focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none"
          >
            <Smartphone className="size-4" aria-hidden />
            Ouvrir
          </button>
        ) : (
          <div className="flex shrink-0 gap-1.5">
            <a
              href={APP_STORE_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-9 items-center rounded-full bg-white px-3 text-xs font-semibold text-gray-900 transition hover:bg-white/90 focus-visible:ring-2 focus-visible:ring-brand focus-visible:outline-none"
            >
              App Store
            </a>
            <a
              href={PLAY_STORE_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-9 items-center rounded-full bg-brand-dark px-3 text-xs font-semibold text-white transition hover:bg-brand-darker focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none"
            >
              Google Play
            </a>
          </div>
        )}
        <button
          type="button"
          onClick={() => setDismissed(true)}
          className="flex size-8 shrink-0 items-center justify-center rounded-full text-white/50 transition hover:bg-white/10 hover:text-white focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none"
          aria-label="Masquer"
        >
          <X className="size-4" aria-hidden />
        </button>
      </div>
    </aside>
  )
}
