import { useEffect, useState } from "react"

/** Less than that is a bar of the browser that comes or goes, in pixels. */
const SMALLEST_KEYBOARD = 100
/** With less over the keyboard, no field fits: a phone on its side, in pixels. */
const SMALLEST_ROOM = 160
/** The browser first moves the page to show the field, in milliseconds. */
const PAGE_MOVE = 200

/** What the keyboard leaves of the page, in pixels. */
export type KeyboardRoom = {
  /** From the bottom of the page: 0 when the browser moved the page that far. */
  bottom: number
  /** The same wherever the page is. */
  height: number
}

/** Nothing when there is no keyboard, or when it leaves too little to follow it. */
const roomOver = (
  { scale, height, offsetTop }: VisualViewport,
  pageHeight: number,
): KeyboardRoom | null => {
  // A page that is zoomed in shows a part of itself too: no keyboard there.
  if (scale > 1.01) return null
  if (pageHeight - height < SMALLEST_KEYBOARD || height < SMALLEST_ROOM)
    return null
  return {
    bottom: Math.max(0, Math.round(pageHeight - offsetTop - height)),
    height: Math.round(height),
  }
}

/**
 * The room that the on-screen keyboard leaves. Browsers draw it over the page,
 * so what is fixed at the bottom would stay behind it.
 */
export const useKeyboardRoom = (sheet: HTMLElement | null) => {
  const [room, setRoom] = useState<KeyboardRoom | null>(null)
  useEffect(() => {
    const viewport = window.visualViewport
    // As high as the page, whatever the browser shows of it. `innerHeight` is
    // not: it shrinks in Safari when the page moves.
    const page = sheet?.parentElement
    if (!viewport || !page) return
    let isFollowing = false
    let opening: ReturnType<typeof setTimeout> | undefined
    const follow = () => {
      const next = roomOver(viewport, page.clientHeight)
      isFollowing = next !== null
      setRoom(next)
    }
    const measure = () => {
      clearTimeout(opening)
      if (isFollowing || !roomOver(viewport, page.clientHeight)) follow()
      else opening = setTimeout(open, PAGE_MOVE)
    }
    // Safari tells the new place of the page only once it has stopped.
    const open = () =>
      viewport.pageTop < window.scrollY - 1 ? measure() : follow()
    measure()
    viewport.addEventListener("resize", measure)
    viewport.addEventListener("scroll", measure)
    return () => {
      clearTimeout(opening)
      viewport.removeEventListener("resize", measure)
      viewport.removeEventListener("scroll", measure)
      setRoom(null)
    }
  }, [sheet])
  return room
}
