import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useRef,
} from "react"
import { type LayoutChangeEvent, Platform } from "react-native"
import { Gesture } from "react-native-gesture-handler"
import Animated, {
  scrollTo,
  useAnimatedReaction,
  useAnimatedRef,
  useAnimatedScrollHandler,
  useSharedValue,
} from "react-native-reanimated"
import { scheduleOnRN } from "react-native-worklets"

import {
  clampRawOffset,
  DEFAULT_PIXELS_PER_HOUR,
  focalPreservingRawOffset,
  fullDayContentHeight,
  resolvePixelsPerHour,
  stepPixelsPerHour,
  usableViewportCenterY,
} from "@/features/calendar/data"
import { Layout } from "@/theme"

import {
  GEOMETRY_EPSILON,
  type TimedViewportGeometry,
} from "./owned-calendar-resize"

/** Scrollable space below 24:00: Android's FAB floats over the grid's end. */
export const SCROLL_CONTENT_BOTTOM_CLEARANCE =
  Platform.OS === "android" ? Layout.fabClearance : 0

/**
 * The most a display-cutout inset changes a width by (~48dp, with margin). A
 * Portrait ↔ Landscape flip changes it by hundreds of points.
 */
export const MAX_CUTOUT_INSET_DELTA = 96

export type CalendarZoomCommand = "in" | "out" | "reset"

export type CalendarZoomSettlement = {
  geometryRevision: number
  pixelsPerHour: number
  rawOffset: number
  sequence: number
  source: "pinch" | "command"
}

export type ViewportGeometryChange = TimedViewportGeometry & {
  rawOffset?: number
}

type ZoomCallbacks = {
  onZoomSettled: (settlement: CalendarZoomSettlement) => void
  onViewportGeometryChange: (geometry: ViewportGeometryChange) => void
  onInteractionInterrupted: () => void
  onInteractionFinished: () => void
}

/**
 * Stable JS entry points to the latest callbacks: the pinch worklets capture
 * these once, so a parent re-render never re-creates the gesture.
 */
function useZoomCallbackBridge(latest: ZoomCallbacks) {
  const callbacks = useRef(latest)
  useLayoutEffect(() => {
    callbacks.current = latest
  })
  return useMemo(
    () => ({
      zoomSettled: (settlement: CalendarZoomSettlement) =>
        callbacks.current.onZoomSettled(settlement),
      viewportGeometryChange: (geometry: ViewportGeometryChange) =>
        callbacks.current.onViewportGeometryChange(geometry),
      interactionInterrupted: () =>
        callbacks.current.onInteractionInterrupted(),
      interactionFinished: () => callbacks.current.onInteractionFinished(),
    }),
    [],
  )
}

export function useOwnedCalendarZoom({
  initialPixelsPerHour,
  initialRawOffset,
  tabBarCover = 0,
  onZoomSettled,
  onViewportGeometryChange,
  onInteractionInterrupted,
  onInteractionFinished,
}: {
  initialPixelsPerHour: number
  initialRawOffset: number
  /** Android: how much of the viewport's bottom the floating tab bar covers. */
  tabBarCover?: number | undefined
  onZoomSettled: (settlement: CalendarZoomSettlement) => void
  onViewportGeometryChange: (geometry: ViewportGeometryChange) => void
  onInteractionInterrupted: () => void
  onInteractionFinished: () => void
}) {
  const appliedPixelsPerHour = useRef<number | null>(null)
  const scrollRef = useAnimatedRef<Animated.ScrollView>()
  const pixelsPerHour = useSharedValue(
    resolvePixelsPerHour(initialPixelsPerHour),
  )
  const rawOffset = useSharedValue(initialRawOffset)
  const viewportHeight = useSharedValue(0)
  const viewportWidth = useSharedValue(0)
  // Authoritative width from the outer shell View: Android Fabric's ScrollView
  // can emit stale `layoutMeasurement.width` / `onLayout` values while
  // SafeAreaView removes landscape cutout insets after rotating to portrait.
  const shellWidth = useSharedValue(0)
  const topInset = useSharedValue(0)
  // iOS reads it off the scroll view, which insets itself for its tab bar.
  const bottomInset = useSharedValue(tabBarCover)
  const focalY = useSharedValue(0)
  const pinchBaselineScale = useSharedValue(
    resolvePixelsPerHour(initialPixelsPerHour),
  )
  const pinchBaselineOffset = useSharedValue(initialRawOffset)
  const pinchBaselineFocalY = useSharedValue(0)
  const pinchBaselinePointerCount = useSharedValue(0)
  const pinchActive = useSharedValue(false)
  const pinchStarted = useSharedValue(false)
  // The last pinch sequence that settled on the UI thread. Monotonic: a newer
  // pinch starting never hides an older settle still queued for React.
  const pinchSettledSequence = useSharedValue(0)
  const pinchSequence = useSharedValue(0)
  const pinchInterruptionSequence = useSharedValue(0)
  const verticalCallbacksBlocked = useSharedValue(false)
  const scrollLocked = useSharedValue(false)
  const verticalTouched = useSharedValue(false)
  const horizontalTouched = useSharedValue(false)
  // Whether the student ever dragged the timeline since it opened.
  const everDragged = useSharedValue(false)
  const scrollRevision = useSharedValue(0)
  const geometryRevision = useSharedValue(0)
  const pinchGeometryRevision = useSharedValue(0)
  // Where the next programmatic scroll lands. `rawOffset` also follows native
  // scroll events, which must never redirect a seek still waiting for its frame.
  const scrollTargetOffset = useSharedValue(initialRawOffset)
  // The newest pinch sequence JS has heard of: a pinch settled past it still
  // owns the scale on the UI thread, whatever React commits meanwhile.
  const acknowledgedPinchSequence = useRef(0)
  const acknowledgePinchSequence = (sequence: number) => {
    acknowledgedPinchSequence.current = Math.max(
      acknowledgedPinchSequence.current,
      sequence,
    )
  }
  const bridge = useZoomCallbackBridge({
    onZoomSettled: (settlement) => {
      acknowledgePinchSequence(settlement.sequence)
      onZoomSettled(settlement)
    },
    onViewportGeometryChange,
    onInteractionInterrupted,
    onInteractionFinished,
  })
  const boundedRawOffset = useMemo(
    () => (requested: number, scale: number) => {
      "worklet"
      // Automatic insets and the viewport are not known on the initial mount.
      if (viewportHeight.get() <= 0)
        return Number.isFinite(requested) ? requested : 0
      return clampRawOffset(requested, {
        contentHeight:
          fullDayContentHeight(scale) + SCROLL_CONTENT_BOTTOM_CLEARANCE,
        viewportHeight: viewportHeight.get(),
        topInset: topInset.get(),
        bottomInset: bottomInset.get(),
      })
    },
    [bottomInset, topInset, viewportHeight],
  )
  const scrollToOffset = (requested: number) => {
    const nextOffset = boundedRawOffset(requested, pixelsPerHour.get())
    rawOffset.set(nextOffset)
    scrollTargetOffset.set(nextOffset)
    scrollRef.current?.scrollTo({ y: nextOffset, animated: false })
    return nextOffset
  }
  /**
   * Seeks on the UI thread, in the frame the native bounds are read: a JS
   * `scrollTo` can land before the new content height commits and clamp.
   */
  const seekOnUiThread = (requested: number) => {
    const nextOffset = boundedRawOffset(requested, pixelsPerHour.get())
    rawOffset.set(nextOffset)
    scrollTargetOffset.set(nextOffset)
    scrollRevision.set(scrollRevision.get() + 1)
    return nextOffset
  }
  // Built once: a commit (a page target, a settle) must never re-create the
  // pinch or the scroll-tracking worklets, or iOS would reconfigure the
  // recognizers mid-touch.
  const { pinchGesture, trackNativeTouch } = useMemo(() => {
    const unlockScrollIfReleased = () => {
      "worklet"
      if (
        pinchStarted.get() ||
        verticalTouched.get() ||
        horizontalTouched.get()
      )
        return
      scrollLocked.set(false)
    }
    // A second finger locks both scroll views: the vertical one would follow
    // the fingers against the focal scroll, and the horizontal one would page.
    // They unlock once every touch on them ends.
    const pinch = Gesture.Pinch()
      .withTestId("owned-calendar-pinch")
      .cancelsTouchesInView(true)
      .onTouchesDown((event) => {
        "worklet"
        if (event.numberOfTouches >= 2) scrollLocked.set(true)
      })
      // A two-finger tap never starts the pinch, and iOS may not finalize a
      // gesture that never began: the lock must not outlive the fingers.
      .onTouchesUp((event) => {
        "worklet"
        if (event.numberOfTouches === 0 && !pinchStarted.get())
          unlockScrollIfReleased()
      })
      .onTouchesCancelled(() => {
        "worklet"
        if (!pinchStarted.get()) unlockScrollIfReleased()
      })
      .onStart((event) => {
        "worklet"
        scrollLocked.set(true)
        pinchGeometryRevision.set(geometryRevision.get())
        verticalCallbacksBlocked.set(true)
        pinchInterruptionSequence.set(pinchInterruptionSequence.get() + 1)
        pinchSequence.set(pinchSequence.get() + 1)
        pinchBaselineScale.set(pixelsPerHour.get())
        pinchBaselineOffset.set(rawOffset.get())
        pinchBaselineFocalY.set(event.focalY)
        pinchBaselinePointerCount.set(event.numberOfPointers)
        focalY.set(event.focalY)
        pinchActive.set(true)
        pinchStarted.set(true)
        scheduleOnRN(bridge.interactionInterrupted)
      })
      .onUpdate((event) => {
        "worklet"
        if (
          !pinchActive.get() ||
          pinchGeometryRevision.get() !== geometryRevision.get()
        )
          return
        // Lifting a finger changes the reported midpoint without moving the
        // grid. Zero-touch trackpad pinches have no two-finger baseline to lose.
        if (pinchBaselinePointerCount.get() >= 2 && event.numberOfPointers < 2)
          return
        const nextScale = resolvePixelsPerHour(
          pinchBaselineScale.get() * event.scale,
        )
        const nextFocalY = Number.isFinite(event.focalY)
          ? event.focalY
          : focalY.get()
        const nextOffset = focalPreservingRawOffset({
          rawOffset: pinchBaselineOffset.get(),
          focalY: pinchBaselineFocalY.get(),
          nextFocalY,
          oldPixelsPerHour: pinchBaselineScale.get(),
          newPixelsPerHour: nextScale,
          geometry: {
            contentHeight:
              fullDayContentHeight(nextScale) + SCROLL_CONTENT_BOTTOM_CLEARANCE,
            viewportHeight: viewportHeight.get(),
            topInset: topInset.get(),
            bottomInset: bottomInset.get(),
          },
        })
        focalY.set(nextFocalY)
        pixelsPerHour.set(nextScale)
        rawOffset.set(nextOffset)
        scrollTargetOffset.set(nextOffset)
        scrollRevision.set(scrollRevision.get() + 1)
      })
      .onEnd((_event, success) => {
        "worklet"
        if (
          !success ||
          !pinchActive.get() ||
          pinchGeometryRevision.get() !== geometryRevision.get()
        )
          return
        const settledScale = resolvePixelsPerHour(pixelsPerHour.get())
        const settledOffset = rawOffset.get()
        pinchSettledSequence.set(pinchSequence.get())
        scheduleOnRN(bridge.zoomSettled, {
          geometryRevision: geometryRevision.get(),
          pixelsPerHour: settledScale,
          rawOffset: settledOffset,
          sequence: pinchSequence.get(),
          source: "pinch",
        })
      })
      .onFinalize((_event, success) => {
        "worklet"
        if (!pinchStarted.get()) {
          unlockScrollIfReleased()
          return
        }
        pinchStarted.set(false)
        if (
          !success &&
          pinchSettledSequence.get() !== pinchSequence.get() &&
          pinchGeometryRevision.get() === geometryRevision.get()
        ) {
          pixelsPerHour.set(pinchBaselineScale.get())
          const restored = boundedRawOffset(
            pinchBaselineOffset.get(),
            pinchBaselineScale.get(),
          )
          rawOffset.set(restored)
          scrollTargetOffset.set(restored)
          scrollRevision.set(scrollRevision.get() + 1)
        }
        pinchActive.set(false)
        // The pinch's last scroll is already issued: native scroll events are
        // the vertical owner's again, even if no new touch starts on it.
        verticalCallbacksBlocked.set(false)
        unlockScrollIfReleased()
        scheduleOnRN(bridge.interactionFinished)
      })

    const track = (axis: "vertical" | "horizontal", down: boolean) => {
      "worklet"
      if (axis === "vertical") verticalTouched.set(down)
      else horizontalTouched.set(down)
      if (!down) unlockScrollIfReleased()
    }
    return { pinchGesture: pinch, trackNativeTouch: track }
  }, [
    bottomInset,
    boundedRawOffset,
    bridge,
    focalY,
    geometryRevision,
    horizontalTouched,
    pinchActive,
    pinchBaselineFocalY,
    pinchBaselineOffset,
    pinchBaselinePointerCount,
    pinchBaselineScale,
    pinchGeometryRevision,
    pinchInterruptionSequence,
    pinchSequence,
    pinchSettledSequence,
    pinchStarted,
    pixelsPerHour,
    rawOffset,
    scrollLocked,
    scrollRevision,
    scrollTargetOffset,
    topInset,
    verticalCallbacksBlocked,
    verticalTouched,
    viewportHeight,
  ])

  /**
   * Forgets every in-flight touch: the app left the foreground, and the
   * fingers' end events (which would unlock scrolling) may never arrive.
   */
  const resetInteractionState = () => {
    // A pinch the app left mid-gesture never settled: its finalize (which
    // rolls back) may never arrive, so the baseline is restored here.
    if (
      pinchStarted.get() &&
      pinchSettledSequence.get() !== pinchSequence.get()
    ) {
      const scale = pinchBaselineScale.get()
      const restored = boundedRawOffset(pinchBaselineOffset.get(), scale)
      pixelsPerHour.set(scale)
      rawOffset.set(restored)
      scrollTargetOffset.set(restored)
      scrollRevision.set(scrollRevision.get() + 1)
    }
    pinchActive.set(false)
    pinchStarted.set(false)
    scrollLocked.set(false)
    verticalCallbacksBlocked.set(false)
    verticalTouched.set(false)
    horizontalTouched.set(false)
  }

  useAnimatedReaction(
    () => scrollRevision.get(),
    (nextRevision, previousRevision) => {
      if (nextRevision === previousRevision) return
      scrollTo(scrollRef, 0, scrollTargetOffset.get(), false)
    },
  )

  // Only iOS has automatic ScrollView contentInsets that change without an
  // onLayout event. On Android, layout dimensions come from onViewportLayout
  // and onShellWidthChange; reading stale event.layoutMeasurement during a
  // rotation scrollTo would rewind viewportWidth to the pre-inset-clear width.
  const trackScrollGeometry = Platform.OS === "ios"
  const onScroll = useAnimatedScrollHandler({
    onBeginDrag: () => {
      everDragged.set(true)
      if (!pinchActive.get()) verticalCallbacksBlocked.set(false)
    },
    onScroll: (event) => {
      const callbacksBlocked = verticalCallbacksBlocked.get()
      if (trackScrollGeometry) {
        const nextWidth = event.layoutMeasurement.width
        const nextHeight = event.layoutMeasurement.height
        const nextTopInset = event.contentInset.top
        const nextBottomInset = event.contentInset.bottom
        // A collapsed frame (a hidden tab, mid-transition) measures nothing.
        const measured = nextWidth > 0 && nextHeight > 0
        // Sub-point noise (layout rounding against the measured frame)
        // is not a resize: re-anchoring on it would scrollTo mid-drag.
        const sameSize =
          Math.abs(nextWidth - viewportWidth.get()) <= GEOMETRY_EPSILON &&
          Math.abs(nextHeight - viewportHeight.get()) <= GEOMETRY_EPSILON
        // The first measured frame has no previous bounds to be clamped by.
        const resized = !sameSize && viewportHeight.get() > 0
        const geometryChanged =
          measured &&
          (!sameSize ||
            Math.abs(nextTopInset - topInset.get()) > GEOMETRY_EPSILON ||
            Math.abs(nextBottomInset - bottomInset.get()) > GEOMETRY_EPSILON)
        if (geometryChanged) {
          viewportWidth.set(nextWidth)
          viewportHeight.set(nextHeight)
          topInset.set(nextTopInset)
          bottomInset.set(nextBottomInset)
          // Only automatic insets arriving on an unchanged frame (mid-drag)
          // carry the native offset: a resized frame's offset is already
          // clamped against its new bounds and must not re-anchor the clock.
          scheduleOnRN(bridge.viewportGeometryChange, {
            width: nextWidth,
            height: nextHeight,
            topInset: nextTopInset,
            bottomInset: nextBottomInset,
            ...(callbacksBlocked || resized
              ? {}
              : { rawOffset: event.contentOffset.y }),
          })
          if (resized) {
            // As on Android: a follow-up scroll event on the new frame (an
            // automatic inset adjustment mid-rotation) must not overwrite
            // the offset with one clamped in it before JS re-anchors.
            verticalCallbacksBlocked.set(true)
            return
          }
        }
      }
      if (callbacksBlocked) return
      // On Android, ReactScrollView.onLayout clamps scrollY during an
      // orientation change and emits onScroll before JS onViewportLayout runs.
      // Drop any scroll event whose height belongs to the incoming frame so
      // rawOffset is not pre-clamped and then double-shifted on resize.
      if (
        !trackScrollGeometry &&
        viewportHeight.get() > 0 &&
        event.layoutMeasurement.height > 0 &&
        Math.abs(event.layoutMeasurement.height - viewportHeight.get()) >
          GEOMETRY_EPSILON
      ) {
        return
      }
      rawOffset.set(event.contentOffset.y)
    },
  })

  // Stable for the mount: they reach the coordinator through the bridge, so
  // a re-render never hands the memoized canvas a new layout handler.
  const { onViewportLayout, onShellWidthChange } = useMemo(() => {
    /**
     * The width a fresh ScrollView layout really has. Fabric's ScrollView can
     * report a width still short of a display-cutout inset the SafeAreaView
     * has already removed; the shell then knows better. Only a wider shell,
     * and only by up to a cutout inset, wins: a shell width measured before a
     * rotation differs by hundreds of points and would rewind the layout.
     */
    const shellCorrectedWidth = (width: number) => {
      const measuredShellWidth = shellWidth.get()
      return measuredShellWidth > width &&
        measuredShellWidth - width <= MAX_CUTOUT_INSET_DELTA
        ? measuredShellWidth
        : width
    }
    const layout = (event: LayoutChangeEvent) => {
      const { width, height } = event.nativeEvent.layout
      // A collapsed frame is not a viewport: anchoring to it would seek nothing.
      if (!(width > 0) || !(height > 0)) return
      const nextWidth =
        Platform.OS === "android" ? shellCorrectedWidth(width) : width
      const resized =
        Math.abs(nextWidth - viewportWidth.get()) > GEOMETRY_EPSILON ||
        Math.abs(height - viewportHeight.get()) > GEOMETRY_EPSILON
      // Block first: Android's ScrollView.onLayout emits a clamped onScroll
      // for the new frame, which must not slip in once the height is updated.
      if (Platform.OS === "android" && resized && viewportHeight.get() > 0)
        verticalCallbacksBlocked.set(true)
      viewportWidth.set(nextWidth)
      viewportHeight.set(height)
      bridge.viewportGeometryChange({
        width: nextWidth,
        height,
        topInset: topInset.get(),
        bottomInset: bottomInset.get(),
      })
    }
    // Android Fabric's Animated.ScrollView can skip a secondary onLayout when
    // an ancestor SafeAreaView removes landscape cutout insets after rotating
    // back to portrait. Syncing from the plain outer shell View keeps
    // pageWidth exact.
    const shellWidthChange = (nextWidth: number) => {
      if (nextWidth <= 0) return
      shellWidth.set(nextWidth)
      const currentHeight = viewportHeight.get()
      if (Math.abs(nextWidth - viewportWidth.get()) <= GEOMETRY_EPSILON) return
      viewportWidth.set(nextWidth)
      if (currentHeight <= 0) return
      bridge.viewportGeometryChange({
        width: nextWidth,
        height: currentHeight,
        topInset: topInset.get(),
        bottomInset: bottomInset.get(),
      })
    }
    return { onViewportLayout: layout, onShellWidthChange: shellWidthChange }
  }, [
    bottomInset,
    bridge,
    shellWidth,
    topInset,
    verticalCallbacksBlocked,
    viewportHeight,
    viewportWidth,
  ])

  // The system bar under the tab bar changed height, and no layout says so.
  const knownTabBarCover = useRef(tabBarCover)
  useEffect(() => {
    if (knownTabBarCover.current === tabBarCover) return
    knownTabBarCover.current = tabBarCover
    bottomInset.set(tabBarCover)
    if (viewportHeight.get() <= 0) return
    bridge.viewportGeometryChange({
      width: viewportWidth.get(),
      height: viewportHeight.get(),
      topInset: topInset.get(),
      bottomInset: tabBarCover,
    })
  }, [
    bottomInset,
    bridge,
    tabBarCover,
    topInset,
    viewportHeight,
    viewportWidth,
  ])

  /**
   * A resize interrupted a pinch: its updates and its settle are filtered by
   * revision, so its scale would stay on the UI thread while React and
   * storage keep the baseline. Restores the baseline scale and offset and
   * ends the pinch. Returns whether there was one.
   *
   * The baseline offset is restored unclamped: `viewportHeight` already holds
   * the incoming frame, and clamping against it would move the old frame's
   * offset (and its clock anchor) before the resize re-anchors it. The
   * geometry seek clamps the final offset against the new bounds.
   */
  const abandonPinchForGeometry = () => {
    if (!pinchActive.get() && !pinchStarted.get()) return false
    pixelsPerHour.set(pinchBaselineScale.get())
    rawOffset.set(pinchBaselineOffset.get())
    pinchStarted.set(false)
    pinchActive.set(false)
    return true
  }

  const invalidateForGeometry = (
    revision: number,
    nextRawOffset: number,
    cancelPrevious: boolean,
  ) => {
    geometryRevision.set(revision)
    // Every geometry seek blocks native scroll callbacks until it lands, the
    // first one included: a scroll event from the old frame would overwrite it.
    verticalCallbacksBlocked.set(true)
    // The geometry seek replaces a zoom's pending re-seek (and its unblock).
    supersedeZoomReseek()
    let interruptionSequence: number | null = null
    if (cancelPrevious) {
      interruptionSequence = pinchInterruptionSequence.get() + 1
      abandonPinchForGeometry()
      pinchInterruptionSequence.set(interruptionSequence)
    }
    // Bounded against the scale that survives the resize: the baseline, if
    // a pinch was rolled back above.
    const bounded = boundedRawOffset(nextRawOffset, pixelsPerHour.get())
    rawOffset.set(bounded)
    scrollTargetOffset.set(bounded)
    scrollRevision.set(scrollRevision.get() + 1)
    // While its main thread is busy, iOS runs a seek of the UI thread before it
    // creates the ScrollView, and drops it: the timeline then stays at 00:00.
    // React Native sends this one after the view, with its content height. It
    // keeps its own orders in line, so every new size sends one too: else the
    // first could run last. A drag or a zoom ends it (a zoom has a sequence).
    if (
      Platform.OS === "ios" &&
      !everDragged.get() &&
      pinchSequence.get() === 0
    )
      scrollRef.current?.scrollTo({ y: bounded, animated: false })
    return interruptionSequence
  }

  // Android clamps a seek against the content height native has: a zoom in
  // near the day's end lands short until the taller day row commits. Native
  // scroll events stay blocked until the seek is re-issued against it.
  const zoomFrames = useRef<number[]>([])
  // Each re-seek's token: a newer zoom, a geometry seek or a user drag
  // supersedes it. Another seek unblocking native scroll events does not.
  const reseekToken = useRef(0)
  const cancelZoomFrames = () => {
    for (const frame of zoomFrames.current) cancelAnimationFrame(frame)
    zoomFrames.current = []
  }
  useEffect(() => cancelZoomFrames, [])
  /** A drag or a geometry seek now owns the offset: drop the zoom re-seek. */
  const supersedeZoomReseek = () => {
    reseekToken.current += 1
    cancelZoomFrames()
  }
  const reseekAfterContentCommit = () => {
    supersedeZoomReseek()
    const token = reseekToken.current
    verticalCallbacksBlocked.set(true)
    // A pinch, a finger on the timeline, or a newer seek owns the offset.
    const superseded = () =>
      pinchActive.get() ||
      verticalTouched.get() ||
      reseekToken.current !== token
    zoomFrames.current.push(
      requestAnimationFrame(() => {
        if (superseded()) return
        scrollRevision.set(scrollRevision.get() + 1)
        zoomFrames.current.push(
          requestAnimationFrame(() => {
            zoomFrames.current = []
            if (!superseded()) verticalCallbacksBlocked.set(false)
          }),
        )
      }),
    )
  }

  const requestZoom = (nextCommand: CalendarZoomCommand) => {
    // A pinch owns the scale until it settles.
    if (pinchActive.get()) return
    const oldScale = pixelsPerHour.get()
    const nextScale =
      nextCommand === "reset"
        ? DEFAULT_PIXELS_PER_HOUR
        : stepPixelsPerHour(oldScale, nextCommand === "in" ? 1 : -1)
    if (nextScale === oldScale) return
    const centerY = usableViewportCenterY(
      viewportHeight.get(),
      topInset.get(),
      bottomInset.get(),
    )
    const nextOffset = focalPreservingRawOffset({
      rawOffset: rawOffset.get(),
      focalY: centerY,
      oldPixelsPerHour: oldScale,
      newPixelsPerHour: nextScale,
      geometry: {
        contentHeight:
          fullDayContentHeight(nextScale) + SCROLL_CONTENT_BOTTOM_CLEARANCE,
        viewportHeight: viewportHeight.get(),
        topInset: topInset.get(),
        bottomInset: bottomInset.get(),
      },
    })
    const sequence = pinchSequence.get() + 1
    pinchSequence.set(sequence)
    pixelsPerHour.set(nextScale)
    rawOffset.set(nextOffset)
    scrollTargetOffset.set(nextOffset)
    scrollRevision.set(scrollRevision.get() + 1)
    if (Platform.OS === "android") reseekAfterContentCommit()
    onZoomSettled({
      geometryRevision: geometryRevision.get(),
      pixelsPerHour: nextScale,
      rawOffset: nextOffset,
      sequence,
      source: "command",
    })
  }

  const applyInitialOffset = useEffectEvent(scrollToOffset)
  useLayoutEffect(() => {
    const nextScale = resolvePixelsPerHour(initialPixelsPerHour)
    const previous = appliedPixelsPerHour.current
    appliedPixelsPerHour.current = nextScale
    // Settled props acknowledge native motion; replaying an acknowledgement
    // can rewind a newer gesture before its own settlement reaches React. A
    // pinch that started before React committed the previous one owns the
    // scale until it settles itself: resetting it here would drop its end.
    // So does one that already settled on the UI thread before this commit,
    // while its own settlement is still on its way to JS.
    if (
      previous !== null &&
      (previous === nextScale ||
        pixelsPerHour.get() === nextScale ||
        pinchActive.get() ||
        pinchStarted.get() ||
        pinchSettledSequence.get() > acknowledgedPinchSequence.current)
    )
      return
    pixelsPerHour.set(nextScale)
    const nextOffset = applyInitialOffset(initialRawOffset)
    pinchBaselineScale.set(nextScale)
    pinchBaselineOffset.set(nextOffset)
    pinchActive.set(false)
    pinchStarted.set(false)
  }, [
    initialPixelsPerHour,
    initialRawOffset,
    pinchActive,
    pinchBaselineOffset,
    pinchBaselineScale,
    pinchSettledSequence,
    pinchStarted,
    pixelsPerHour,
  ])

  return {
    acknowledgePinchSequence,
    geometryRevision,
    onScroll,
    onShellWidthChange,
    onViewportLayout,
    abandonPinchForGeometry,
    invalidateForGeometry,
    pinchActive,
    pinchGesture,
    pinchInterruptionSequence,
    pinchSequence,
    pinchSettledSequence,
    pixelsPerHour,
    rawOffset,
    requestZoom,
    resetInteractionState,
    scrollToOffset,
    seekOnUiThread,
    supersedeZoomReseek,
    scrollLocked,
    scrollTargetOffset,
    scrollRef,
    trackNativeTouch,
    verticalCallbacksBlocked,
  }
}
