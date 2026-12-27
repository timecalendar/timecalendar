import {
  type ComponentRef,
  createContext,
  type ReactNode,
  type RefObject,
  useContext,
  useRef,
} from "react"
import {
  AccessibilityInfo,
  Keyboard,
  Platform,
  type ScrollViewInstance,
  type View,
} from "react-native"
import {
  KeyboardController,
  KeyboardEvents,
} from "react-native-keyboard-controller"
import { SafeAreaInsetsContext } from "react-native-safe-area-context"

import { useHeaderOverlapInset } from "@/components/chrome"
import { Spacing } from "@/theme"

type Part = ComponentRef<typeof View>

export type Reveal = (part: Part | null, onRevealed?: () => void) => void

type Box = { top: number; bottom: number }

// What lies over the scroller, from its own edges.
type Covered = { top: number; bottom: number }

// The time of an animated scroll of the system.
const SCROLL_MS = 350

// Longer than a keyboard takes to close. One that is still there after it stays.
const KEYBOARD_MS = 400

const REVEAL_MARGIN = Spacing.four

const RevealContext = createContext<Reveal>((_part, onRevealed) =>
  onRevealed?.(),
)

/**
 * Scrolls the form just enough to show the whole of a part that opened in it, as the
 * system does for a calendar in a form. A part that shows already does not move, and
 * one taller than the page shows its start.
 *
 * Call it from the `onLayout` of the part: its room exists by then. A keyboard that
 * is there gets the time to close first, for the part often opens as a field is left.
 *
 * `onRevealed` runs once the page is still, and at once when nothing has to move or
 * when no KeyboardSafeActionLayout is around. When several parts ask meanwhile, the
 * page goes to the last one, and each part that is still there gets one answer at the
 * end: that of its last call. An inline calendar of the system waits for it: opened at
 * the edge of the screen, it adds the room of the home indicator to its own height and
 * keeps it.
 */
export const useReveal = (): Reveal => useContext(RevealContext)

type RevealProviderProps = {
  scroller: RefObject<ScrollViewInstance | null>
  // The scroller goes down to the edge of the screen, so the system bar and the
  // keyboard lie over it. Above an action region neither does.
  reachesScreenEdge: boolean
  children: ReactNode
}

export function RevealProvider({
  scroller,
  reachesScreenEdge,
  children,
}: RevealProviderProps) {
  const systemBar = useContext(SafeAreaInsetsContext)?.bottom ?? 0
  const header = useHeaderOverlapInset()
  const newest = useRef<symbol | null>(null)
  const waiting = useRef(new Map<Part, () => void>())
  const lastScroll = useRef<Promise<void> | null>(null)
  const reveal: Reveal = (part, onRevealed) => {
    if (!part) return
    const request = Symbol()
    newest.current = request
    if (onRevealed) waiting.current.set(part, onRevealed)
    const isLast = () => newest.current === request
    const covered = () => ({
      top: header,
      bottom: reachesScreenEdge ? coveredAtScreenEdge(systemBar) : 0,
    })
    void revealIn(scroller, part, {
      covered,
      lastScroll,
      isWanted: () => isLast() && part.isConnected,
    }).then(() => {
      if (!isLast()) return
      const answers = [...waiting.current]
      waiting.current.clear()
      for (const [asked, answer] of answers) if (asked.isConnected) answer()
    })
  }
  return <RevealContext value={reveal}>{children}</RevealContext>
}

// iPhone counts the home indicator in the height of its keyboard, Android leaves the
// navigation bar out of it.
function coveredAtScreenEdge(systemBar: number): number {
  const keyboard = KeyboardController.isVisible()
    ? (Keyboard.metrics()?.height ?? 0)
    : 0
  return Platform.OS === "ios"
    ? Math.max(keyboard, systemBar)
    : keyboard + systemBar
}

async function revealIn(
  scroller: RefObject<ScrollViewInstance | null>,
  part: Part,
  {
    covered,
    lastScroll,
    isWanted,
  }: {
    covered: () => Covered
    lastScroll: RefObject<Promise<void> | null>
    isWanted: () => boolean
  },
): Promise<void> {
  // A page that still moves for another part has no true measure either.
  const [reducedMotion] = await Promise.all([
    prefersReducedMotion(),
    keyboardAtRest(),
    lastScroll.current,
  ])
  const page = scroller.current
  const viewport = page?.getNativeScrollRef()
  const content = page?.getInnerViewRef()
  if (!page || !viewport || !content || !isWanted()) return
  const [frame, inner, box] = await Promise.all([
    boxOf(viewport),
    boxOf(content),
    boxOf(part),
  ])
  if (!isWanted()) return
  // Read last: nothing waits between what covers the page and the scroll.
  const { top, bottom } = covered()
  const hidden = box.bottom + REVEAL_MARGIN - (frame.bottom - bottom)
  const roomAbove = box.top - REVEAL_MARGIN - (frame.top + top)
  const distance = Math.min(hidden, roomAbove)
  if (distance <= 0) return
  const animated = !reducedMotion
  page.scrollTo({ y: frame.top - inner.top + distance, animated })
  if (!animated) return
  lastScroll.current = wait(SCROLL_MS)
  await lastScroll.current
}

// The page moves back by itself while the keyboard closes, so a measure is true only
// after the end of it.
function keyboardAtRest(): Promise<void> {
  if (!KeyboardController.isVisible()) return Promise.resolve()
  return new Promise((resolve) => {
    const end = () => {
      clearTimeout(timer)
      closed.remove()
      resolve()
    }
    const closed = KeyboardEvents.addListener("keyboardDidHide", end)
    const timer = setTimeout(end, KEYBOARD_MS)
  })
}

function boxOf(view: Pick<Part, "measureInWindow">): Promise<Box> {
  return new Promise((resolve) => {
    view.measureInWindow((_x, top, _width, height) =>
      resolve({ top, bottom: top + height }),
    )
  })
}

// Without an answer of the system, nothing slides.
function prefersReducedMotion(): Promise<boolean> {
  return AccessibilityInfo.isReduceMotionEnabled().catch(() => true)
}

function wait(milliseconds: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, milliseconds)
  })
}
