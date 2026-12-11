import { useMemo } from "react"
import { Gesture, type GestureType } from "react-native-gesture-handler"
import {
  cancelAnimation,
  type SharedValue,
  useSharedValue,
} from "react-native-reanimated"
import { scheduleOnRN } from "react-native-worklets"

/** A release faster than this (px/s) pages in its direction whatever the drag. */
const FLING_VELOCITY = 350
/** A slow release pages once the finger has dragged this fraction of a page. */
const COMMIT_FRACTION = 0.33
/**
 * Minimum finger travel (pt) before deciding horizontal paging vs vertical
 * scroll. Matches native touch slop so vertical drags begin immediately.
 */
const DIRECTION_SLOP = 8
const DIRECTION_SLOP_SQ = DIRECTION_SLOP * DIRECTION_SLOP
/**
 * Horizontal-to-vertical ratio required to claim the drag (~41° cone): every
 * 30° thumb diagonal (ratio 1.73) clears this cleanly even when touch samples
 * coalesce across frames, while vertical drags fail immediately at 8 pt.
 */
const HORIZONTAL_BIAS = 1.15
/** A touch's generation once it is retired: no pager generation matches it. */
const RETIRED_TOUCH = -2

/**
 * The pager's UI-thread pan. Uses a direction cone via `manualActivation`
 * rather than RNGH's box `activeOffsetX`/`failOffsetY` (where `shouldFail`
 * runs before `shouldActivate` and drops fast 30° diagonals on coalesced
 * samples). Blocks the native vertical scroll until it fails or activates; a
 * second finger fails it so the pinch can take over.
 *
 * Built once per set of (stable) inputs: re-creating it on a commit would
 * reconfigure the native recognizer mid-touch.
 */
export function usePagerPanGesture({
  livePage,
  targetPage,
  moving,
  frozen,
  activeGeneration,
  pageWidth,
  scrollLocked,
  nativeScrollGesture,
  trackNativeTouch,
  settleTo,
  onPanActive,
}: {
  livePage: SharedValue<number>
  targetPage: SharedValue<number>
  moving: SharedValue<boolean>
  frozen: SharedValue<boolean>
  activeGeneration: SharedValue<number>
  pageWidth: SharedValue<number>
  scrollLocked: SharedValue<boolean>
  nativeScrollGesture: GestureType
  trackNativeTouch: (axis: "horizontal", down: boolean) => void
  settleTo: (index: number, velocity: number) => void
  /** A finger started (`true`) or stopped (`false`) dragging the pager. */
  onPanActive: (active: boolean, generation: number) => void
}) {
  const startPage = useSharedValue(0)
  const startTranslation = useSharedValue(0)
  const basePage = useSharedValue(0)
  const touchStartX = useSharedValue(0)
  const touchStartY = useSharedValue(0)
  const directionDecided = useSharedValue(false)
  const panActive = useSharedValue(false)
  // The space generation a touch began in. A space switch (Week ↔ Day)
  // mid-drag retires the touch: it must not move or page the new space.
  const panGeneration = useSharedValue(-1)

  const panGesture = useMemo(
    () =>
      Gesture.Pan()
        .withTestId("owned-calendar-pager-pan")
        .manualActivation(true)
        .maxPointers(1)
        .blocksExternalGesture(nativeScrollGesture)
        .onTouchesDown((event, stateManager) => {
          "worklet"
          if (scrollLocked.get() || event.numberOfTouches > 1) {
            directionDecided.set(true)
            stateManager.fail()
            return
          }
          const touch = event.allTouches[0]
          if (touch === undefined) return
          // Captured here too: the direction decision may run before onBegin.
          panGeneration.set(activeGeneration.get())
          touchStartX.set(touch.absoluteX)
          touchStartY.set(touch.absoluteY)
          directionDecided.set(false)
        })
        .onTouchesMove((event, stateManager) => {
          "worklet"
          if (directionDecided.get()) return
          const touch = event.allTouches[0]
          if (
            // A space switch (Week ↔ Day) retired this touch before it
            // activated: it must never start paging the new space.
            panGeneration.get() !== activeGeneration.get() ||
            scrollLocked.get() ||
            event.numberOfTouches !== 1 ||
            touch === undefined
          ) {
            directionDecided.set(true)
            stateManager.fail()
            return
          }
          const dx = touch.absoluteX - touchStartX.get()
          const dy = touch.absoluteY - touchStartY.get()
          if (dx * dx + dy * dy < DIRECTION_SLOP_SQ) return
          directionDecided.set(true)
          if (Math.abs(dx) >= Math.abs(dy) * HORIZONTAL_BIAS) {
            stateManager.activate()
          } else {
            stateManager.fail()
          }
        })
        .onTouchesUp((_event, stateManager) => {
          "worklet"
          if (directionDecided.get()) return
          directionDecided.set(true)
          stateManager.fail()
        })
        .onTouchesCancelled((_event, stateManager) => {
          "worklet"
          if (directionDecided.get()) return
          directionDecided.set(true)
          stateManager.fail()
        })
        .onBegin(() => {
          "worklet"
          panGeneration.set(activeGeneration.get())
          trackNativeTouch("horizontal", true)
          // A finger on a moving pager holds it where it is.
          if (moving.get()) {
            cancelAnimation(livePage)
            frozen.set(true)
          }
        })
        .onStart((event) => {
          "worklet"
          // A retired touch claims nothing: its end and finalize skip the
          // settle, so `moving` set here would never clear.
          if (panGeneration.get() !== activeGeneration.get()) return
          frozen.set(false)
          moving.set(true)
          panActive.set(true)
          scheduleOnRN(onPanActive, true, panGeneration.get())
          startPage.set(livePage.get())
          // Measured from activation, so the slop does not jump the page.
          startTranslation.set(event.translationX)
          basePage.set(targetPage.get())
        })
        .onUpdate((event) => {
          "worklet"
          const width = pageWidth.get()
          if (
            scrollLocked.get() ||
            !(width > 0) ||
            panGeneration.get() !== activeGeneration.get()
          )
            return
          const base = basePage.get()
          const start = startPage.get()
          const dragged = (event.translationX - startTranslation.get()) / width
          // When rapid swipes stack ahead of the spring (`start` more than one
          // page behind `base`), clamping to `[base - 1, base + 1]` would snap
          // `livePage` forward on a reversal. Include `start` in the clamp range.
          const low = Math.min(start, base) - 1
          const high = Math.max(start, base) + 1
          livePage.set(Math.min(Math.max(start - dragged, low), high))
        })
        .onEnd((event, success) => {
          "worklet"
          // Each swipe moves the target at most one page from the one in flight,
          // so rapid swipes accumulate and a reversal returns exactly one page.
          if (panGeneration.get() !== activeGeneration.get()) return
          const base = basePage.get()
          const width = pageWidth.get()
          const released = success && !scrollLocked.get() && width > 0
          let next = base
          if (released && Math.abs(event.velocityX) > FLING_VELOCITY)
            next = base - Math.sign(event.velocityX)
          else if (released) {
            // Measure commit distance directly from finger travel so a clamp on
            // `livePage` can never invert the swipe direction.
            const dragged =
              -(event.translationX - startTranslation.get()) / width
            if (Math.abs(dragged) > COMMIT_FRACTION)
              next = base + Math.sign(dragged)
          }
          settleTo(next, released ? -event.velocityX / width : 0)
        })
        .onFinalize(() => {
          "worklet"
          directionDecided.set(false)
          trackNativeTouch("horizontal", false)
          if (panActive.get()) {
            panActive.set(false)
            scheduleOnRN(onPanActive, false, panGeneration.get())
          }
          // A touch that never became a swipe releases the held pager (a
          // retired space's touch holds nothing: its adoption reset the pager).
          if (!frozen.get() || panGeneration.get() !== activeGeneration.get())
            return
          frozen.set(false)
          settleTo(targetPage.get(), 0)
        }),
    [
      activeGeneration,
      basePage,
      directionDecided,
      frozen,
      livePage,
      moving,
      nativeScrollGesture,
      onPanActive,
      pageWidth,
      panActive,
      panGeneration,
      scrollLocked,
      settleTo,
      startPage,
      startTranslation,
      targetPage,
      touchStartX,
      touchStartY,
      trackNativeTouch,
    ],
  )

  // A space switch (Week ↔ Day), or the app leaving the foreground, retires
  // any touch in flight: its finalize may never come (the recognizer can be
  // reconfigured or unmounted), so the pan forgets it, its native touch no
  // longer holds the scroll lock, and its late events match no generation.
  const resetPan = useMemo(
    () => () => {
      "worklet"
      directionDecided.set(false)
      const wasPanning = panActive.get()
      if (wasPanning) {
        panActive.set(false)
        scheduleOnRN(onPanActive, false, panGeneration.get())
      }
      panGeneration.set(RETIRED_TOUCH)
      trackNativeTouch("horizontal", false)
      // Whether a finger was dragging the pager.
      return wasPanning
    },
    [directionDecided, onPanActive, panActive, panGeneration, trackNativeTouch],
  )

  return { panGesture, resetPan }
}
