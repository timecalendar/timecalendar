import { Gesture, type GestureType } from "react-native-gesture-handler"
import {
  cancelAnimation,
  type SharedValue,
  useSharedValue,
} from "react-native-reanimated"

/** A release faster than this (px/s) pages in its direction whatever the drag. */
const FLING_VELOCITY = 350
/** A slow release pages once the finger has dragged this fraction of a page. */
const COMMIT_FRACTION = 0.33
/** Horizontal travel (px) before the pan claims the touch. */
const ACTIVE_X = 10
/** Vertical travel (px) that fails the pan to the vertical scroll (~1.8:1 ratio so 30° diagonals reliably page). */
const FAIL_Y = 18

/**
 * The pager's UI-thread pan. It blocks the native vertical scroll until it
 * fails (a vertical drag, past `SLOP`), and cancels it once a swipe activates;
 * a second finger fails it so the pinch can take over.
 */
export function usePagerPanGesture({
  livePage,
  targetPage,
  moving,
  frozen,
  pageWidth,
  scrollLocked,
  nativeScrollGesture,
  trackNativeTouch,
  settleTo,
}: {
  livePage: SharedValue<number>
  targetPage: SharedValue<number>
  moving: SharedValue<boolean>
  frozen: SharedValue<boolean>
  pageWidth: number
  scrollLocked: SharedValue<boolean>
  nativeScrollGesture: GestureType
  trackNativeTouch: (axis: "horizontal", down: boolean) => void
  settleTo: (index: number, velocity: number) => void
}) {
  const startPage = useSharedValue(0)
  const startTranslation = useSharedValue(0)
  const basePage = useSharedValue(0)

  return Gesture.Pan()
    .withTestId("owned-calendar-pager-pan")
    .activeOffsetX([-ACTIVE_X, ACTIVE_X])
    .failOffsetY([-FAIL_Y, FAIL_Y])
    .maxPointers(1)
    .blocksExternalGesture(nativeScrollGesture)
    .onBegin(() => {
      "worklet"
      trackNativeTouch("horizontal", true)
      // A finger on a moving pager holds it where it is.
      if (moving.get()) {
        cancelAnimation(livePage)
        frozen.set(true)
      }
    })
    .onStart((event) => {
      "worklet"
      frozen.set(false)
      moving.set(true)
      startPage.set(livePage.get())
      // Measured from activation, so the slop does not jump the page.
      startTranslation.set(event.translationX)
      basePage.set(targetPage.get())
    })
    .onUpdate((event) => {
      "worklet"
      if (scrollLocked.get() || !(pageWidth > 0)) return
      const base = basePage.get()
      const dragged = (event.translationX - startTranslation.get()) / pageWidth
      livePage.set(
        Math.min(Math.max(startPage.get() - dragged, base - 1), base + 1),
      )
    })
    .onEnd((event, success) => {
      "worklet"
      // Each swipe moves the target at most one page from the one in flight,
      // so rapid swipes accumulate and a reversal returns exactly one page.
      const base = basePage.get()
      const released = success && !scrollLocked.get() && pageWidth > 0
      let next = base
      if (released && Math.abs(event.velocityX) > FLING_VELOCITY)
        next = base - Math.sign(event.velocityX)
      else if (released) {
        const dragged = livePage.get() - startPage.get()
        if (Math.abs(dragged) > COMMIT_FRACTION)
          next = base + Math.sign(dragged)
      }
      settleTo(next, released ? -event.velocityX / pageWidth : 0)
    })
    .onFinalize(() => {
      "worklet"
      trackNativeTouch("horizontal", false)
      // A touch that never became a swipe releases the held pager.
      if (!frozen.get()) return
      frozen.set(false)
      settleTo(targetPage.get(), 0)
    })
}
