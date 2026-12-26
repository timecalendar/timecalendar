import {
  type ComponentRef,
  createContext,
  type ReactNode,
  type RefObject,
  useContext,
} from "react"
import {
  AccessibilityInfo,
  Keyboard,
  Platform,
  type ScrollViewInstance,
  type View,
} from "react-native"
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

const REVEAL_MARGIN = Spacing.four

const RevealContext = createContext<Reveal>((_part, onRevealed) =>
  onRevealed?.(),
)

/**
 * Scrolls the form just enough to show the whole of a part that opened in it, as the
 * system does for a calendar in a form. A part that shows already does not move, and
 * one taller than the page shows its start.
 *
 * Call it from the `onLayout` of the part: its room exists by then. `onRevealed` runs
 * once the page is still, and at once when nothing has to move or when no
 * KeyboardSafeActionLayout is around. An inline calendar of the system waits for it:
 * opened at the edge of the screen, it adds the room of the home indicator to its own
 * height and keeps it.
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
  const reveal: Reveal = (part, onRevealed) => {
    const bottom = reachesScreenEdge ? coveredAtScreenEdge(systemBar) : 0
    void revealIn(scroller.current, part, { top: header, bottom }).then(
      onRevealed,
    )
  }
  return <RevealContext value={reveal}>{children}</RevealContext>
}

// iPhone counts the home indicator in the height of its keyboard, Android leaves the
// navigation bar out of it.
function coveredAtScreenEdge(systemBar: number): number {
  const keyboard = Keyboard.metrics()?.height ?? 0
  return Platform.OS === "ios"
    ? Math.max(keyboard, systemBar)
    : keyboard + systemBar
}

async function revealIn(
  scroller: ScrollViewInstance | null,
  part: Part | null,
  covered: Covered,
): Promise<void> {
  const viewport = scroller?.getNativeScrollRef()
  const content = scroller?.getInnerViewRef()
  if (!scroller || !viewport || !content || !part) return
  const [page, inner, box] = await Promise.all([
    boxOf(viewport),
    boxOf(content),
    boxOf(part),
  ])
  const hidden = box.bottom + REVEAL_MARGIN - (page.bottom - covered.bottom)
  const roomAbove = box.top - REVEAL_MARGIN - (page.top + covered.top)
  const distance = Math.min(hidden, roomAbove)
  if (distance <= 0) return
  const animated = !(await prefersReducedMotion())
  scroller.scrollTo({ y: page.top - inner.top + distance, animated })
  if (animated) await wait(SCROLL_MS)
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
