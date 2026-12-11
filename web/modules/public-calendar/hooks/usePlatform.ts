"use client"

import { useSyncExternalStore } from "react"

export type Platform = "ios" | "android" | "desktop"

const subscribe = () => () => {}

function detectPlatform(): Platform {
  const userAgent = navigator.userAgent
  if (/android/i.test(userAgent)) return "android"
  // iPadOS 13+ reports itself as a Mac with touch support.
  if (
    /iphone|ipad|ipod/i.test(userAgent) ||
    (/macintosh/i.test(userAgent) && navigator.maxTouchPoints > 1)
  ) {
    return "ios"
  }
  return "desktop"
}

/** The visitor's platform; "desktop" on the server. */
export function usePlatform(): Platform {
  return useSyncExternalStore(subscribe, detectPlatform, () => "desktop")
}
