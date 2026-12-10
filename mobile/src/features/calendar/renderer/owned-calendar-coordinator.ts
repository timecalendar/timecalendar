import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react"
import {
  AppState,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Platform,
} from "react-native"
import { Gesture } from "react-native-gesture-handler"

import {
  type CalendarTimelineMode,
  dayKey,
  minuteOfDayInZone,
  nowAnchoredRawOffset,
} from "@/features/calendar/data"

import {
  type CalendarResizeSnapshot,
  normalizeTimedViewportGeometry,
  replaceCalendarViewportGeometry,
  sameViewportSize,
  type TimedViewportGeometry,
} from "./owned-calendar-resize"
import {
  type CalendarZoomSettlement,
  SCROLL_CONTENT_BOTTOM_CLEARANCE,
  useOwnedCalendarZoom,
} from "./owned-calendar-zoom"

export type OwnedCalendarCoordinatorProps = {
  anchor: Date
  mode: CalendarTimelineMode
  displayZone: string
  currentDate: Date
  initialVerticalOffset: number
  /**
   * `initialVerticalOffset` is a settled offset this timeline already had
   * (Week/Day → Agenda → Week/Day): the first measurement keeps it instead of
   * seeking the current minute.
   */
  preserveInitialVerticalOffset?: boolean | undefined
  initialPixelsPerHour: number
  onVerticalOffsetSettled: (offset: number) => void
  onZoomSettled: (settlement: CalendarZoomSettlement) => void
}

/** The vertical owner and the pinch: the day's clock axis, shared by every page. */
export function useOwnedCalendarCoordinator({
  anchor,
  mode,
  displayZone,
  currentDate,
  initialVerticalOffset,
  preserveInitialVerticalOffset = false,
  initialPixelsPerHour,
  onVerticalOffsetSettled,
  onZoomSettled,
}: OwnedCalendarCoordinatorProps) {
  const [viewportWidth, setViewportWidth] = useState(0)
  const [geometryRevision, setGeometryRevision] = useState(0)
  const geometryRevisionRef = useRef(0)
  const resizeSnapshotRef = useRef<CalendarResizeSnapshot | null>(null)
  const committedVerticalOffsetRef = useRef(initialVerticalOffset)
  const verticalCandidateRef = useRef<number | null>(null)
  const verticalFrameRef = useRef<number | null>(null)
  const movementOwnedRef = useRef(false)
  const handledPinchSequenceRef = useRef(0)
  const settledZoomSequenceRef = useRef(0)
  const nowMinuteOfDay = minuteOfDayInZone(currentDate, displayZone)
  const onViewportGeometryChange = (
    geometry: TimedViewportGeometry & { rawOffset?: number },
  ) => {
    const previous = resizeSnapshotRef.current
    const pixelsPerHour = zoom.pixelsPerHour.get()
    // iOS reports the automatic insets with the first scroll event, so they
    // arrive while the student is dragging. The frame has not moved: keep
    // their offset instead of re-anchoring the clock with a scrollTo mid-drag.
    if (
      previous !== null &&
      geometry.rawOffset !== undefined &&
      movementOwnedRef.current &&
      sameViewportSize(previous.geometry, geometry)
    ) {
      resizeSnapshotRef.current = {
        ...previous,
        geometry: normalizeTimedViewportGeometry(geometry),
        rawOffset: geometry.rawOffset,
      }
      return
    }
    // `previous === null` is the first complete timed-viewport measurement of
    // this mount — the one moment the usable height and the automatic insets
    // exist and no student scroll can be discarded. That is where a fresh
    // timeline seeks the current minute (a returning one keeps its settled
    // offset); every later revision keeps T07's clock-anchor behaviour.
    let rawOffset: number
    if (previous !== null)
      rawOffset = geometry.rawOffset ?? zoom.rawOffset.get()
    else if (preserveInitialVerticalOffset) rawOffset = initialVerticalOffset
    else
      rawOffset = nowAnchoredRawOffset({
        minuteOfDay: nowMinuteOfDay,
        pixelsPerHour,
        geometry: {
          viewportHeight: geometry.height,
          topInset: geometry.topInset,
          bottomInset: geometry.bottomInset,
        },
        contentBottomClearance: SCROLL_CONTENT_BOTTOM_CLEARANCE,
      })
    const next = replaceCalendarViewportGeometry(previous, geometry, {
      dateIdentity: dayKey(anchor, displayZone),
      mode,
      pixelsPerHour,
      rawOffset,
      contentBottomClearance: SCROLL_CONTENT_BOTTOM_CLEARANCE,
    })
    if (next === previous) return

    // The resize seeks its own offset: a drag it interrupted no longer owns
    // vertical movement (its end events are filtered by revision).
    releaseMovementUnlessPinching()
    cancelVerticalCandidate()
    geometryRevisionRef.current = next.geometryRevision
    resizeSnapshotRef.current = next
    committedVerticalOffsetRef.current = next.rawOffset
    const interruptionSequence = zoom.invalidateForGeometry(
      next.geometryRevision,
      next.rawOffset,
      previous !== null,
    )
    if (interruptionSequence !== null)
      handledPinchSequenceRef.current = interruptionSequence
    setViewportWidth(next.geometry.width)
    setGeometryRevision(next.geometryRevision)
  }
  const zoom = useOwnedCalendarZoom({
    initialPixelsPerHour,
    initialRawOffset: initialVerticalOffset,
    onViewportGeometryChange,
    onInteractionInterrupted: () => {
      movementOwnedRef.current = true
      cancelVerticalCandidate()
    },
    onInteractionFinished: () => {
      movementOwnedRef.current = false
    },
    onZoomSettled: (settlement) => {
      if (
        settlement.geometryRevision !== geometryRevisionRef.current ||
        settlement.sequence <= settledZoomSequenceRef.current
      ) {
        return
      }
      settledZoomSequenceRef.current = settlement.sequence
      committedVerticalOffsetRef.current = settlement.rawOffset
      onZoomSettled(settlement)
    },
  })
  const {
    pinchActive,
    pinchGesture,
    pinchInterruptionSequence,
    resetInteractionState,
    scrollRef,
    scrollToOffset,
    trackNativeTouch,
    verticalCallbacksBlocked,
  } = zoom
  // Interruptible: the horizontal pan blocks it until the pan fails (a
  // vertical drag), and cancels it once a swipe activates. Built once, so a
  // commit never reconfigures the native recognizer mid-touch.
  const nativeScrollGesture = useMemo(
    () =>
      Gesture.Native()
        .withTestId("owned-calendar-native-scroll")
        .simultaneousWithExternalGesture(pinchGesture)
        .onBegin(() => {
          "worklet"
          trackNativeTouch("vertical", true)
          if (!pinchActive.get()) verticalCallbacksBlocked.set(false)
        })
        .onFinalize(() => {
          "worklet"
          trackNativeTouch("vertical", false)
        }),
    [pinchActive, pinchGesture, trackNativeTouch, verticalCallbacksBlocked],
  )

  /** Ends a movement claim that no settle will end; a pinch keeps its own. */
  const releaseMovementUnlessPinching = () => {
    if (!pinchActive.get()) movementOwnedRef.current = false
  }

  const cancelVerticalCandidate = () => {
    if (verticalFrameRef.current !== null) {
      cancelAnimationFrame(verticalFrameRef.current)
      verticalFrameRef.current = null
    }
    verticalCandidateRef.current = null
  }

  const observePinchInterruption = () => {
    const sequence = pinchInterruptionSequence.get()
    if (sequence === handledPinchSequenceRef.current) return
    handledPinchSequenceRef.current = sequence
    cancelVerticalCandidate()
  }

  const verticalCallbacksAreBlocked = () => {
    observePinchInterruption()
    return verticalCallbacksBlocked.get()
  }

  const settleVertical = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    movementOwnedRef.current = false
    if (geometryRevision !== geometryRevisionRef.current) return
    if (verticalCallbacksAreBlocked()) return
    cancelVerticalCandidate()
    const nextOffset = event.nativeEvent.contentOffset.y
    committedVerticalOffsetRef.current = nextOffset
    onVerticalOffsetSettled(nextOffset)
  }

  const onScrollEndDrag = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    // Every branch that drops the drag's end also drops its movement claim:
    // nothing else would clear it, and taps would stay blocked.
    if (
      geometryRevision !== geometryRevisionRef.current ||
      verticalCallbacksAreBlocked()
    ) {
      releaseMovementUnlessPinching()
      return
    }
    cancelVerticalCandidate()
    verticalCandidateRef.current = event.nativeEvent.contentOffset.y
    const candidateGeometryRevision = geometryRevision
    verticalFrameRef.current = requestAnimationFrame(() => {
      verticalFrameRef.current = null
      const nextOffset = verticalCandidateRef.current
      verticalCandidateRef.current = null
      if (
        nextOffset === null ||
        candidateGeometryRevision !== geometryRevisionRef.current
      ) {
        releaseMovementUnlessPinching()
        return
      }
      committedVerticalOffsetRef.current = nextOffset
      movementOwnedRef.current = false
      onVerticalOffsetSettled(nextOffset)
    })
  }

  const onScrollBeginDrag = () => {
    observePinchInterruption()
    if (pinchActive.get()) return
    // A user drag supersedes any prior programmatic seek, even if RNGH's
    // native gesture was delayed by the horizontal pan's waitFor on Android.
    verticalCallbacksBlocked.set(false)
    movementOwnedRef.current = true
    cancelVerticalCandidate()
  }

  const onMomentumScrollBegin = () => {
    movementOwnedRef.current = true
    cancelVerticalCandidate()
  }

  // Today: seek the current minute in the measured viewport, the same anchor
  // a fresh timeline opens on. Before the first measurement there is nothing
  // to anchor; the first measurement itself seeks now.
  const scrollToNow = () => {
    const snapshot = resizeSnapshotRef.current
    if (snapshot === null || pinchActive.get()) return
    cancelVerticalCandidate()
    // The seek replaces any drag or momentum in flight.
    movementOwnedRef.current = false
    const nextOffset = scrollToOffset(
      nowAnchoredRawOffset({
        minuteOfDay: nowMinuteOfDay,
        pixelsPerHour: zoom.pixelsPerHour.get(),
        geometry: {
          viewportHeight: snapshot.geometry.height,
          topInset: snapshot.geometry.topInset,
          bottomInset: snapshot.geometry.bottomInset,
        },
        contentBottomClearance: SCROLL_CONTENT_BOTTOM_CLEARANCE,
      }),
    )
    committedVerticalOffsetRef.current = nextOffset
    onVerticalOffsetSettled(nextOffset)
  }

  const isVerticalMovementOwned = () =>
    movementOwnedRef.current || pinchActive.get()

  const applyAndroidGeometrySeek = useEffectEvent(() => {
    if (pinchActive.get() || movementOwnedRef.current) return
    if (resizeSnapshotRef.current !== null) {
      scrollToOffset(resizeSnapshotRef.current.rawOffset)
    }
    verticalCallbacksBlocked.set(false)
  })

  // A resize blocks vertical callbacks until its scrollTo lands. On iOS, React
  // commit is enough (scrollToOverflowEnabled avoids stale clamping). On
  // Android, native ScrollView.scrollTo clamps against the pre-rotation height
  // until the next animation frame commits the new bounds — re-seek there and
  // keep callbacks blocked across intermediate orientation scroll events.
  useEffect(() => {
    if (geometryRevision === 0 || pinchActive.get()) return
    if (Platform.OS !== "android") {
      verticalCallbacksBlocked.set(false)
      return
    }
    const frame = requestAnimationFrame(() => applyAndroidGeometrySeek())
    return () => cancelAnimationFrame(frame)
  }, [geometryRevision, pinchActive, verticalCallbacksBlocked])

  const restoreVerticalOffset = useEffectEvent(() => {
    scrollToOffset(committedVerticalOffsetRef.current)
  })
  const forgetInteractions = useEffectEvent(() => resetInteractionState())
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") return
      // The fingers' end events may never arrive once the app leaves the
      // foreground: a stuck lock would freeze both scroll views on return.
      forgetInteractions()
      if (verticalFrameRef.current !== null) {
        cancelAnimationFrame(verticalFrameRef.current)
        verticalFrameRef.current = null
      }
      verticalCandidateRef.current = null
      movementOwnedRef.current = false
      restoreVerticalOffset()
    })
    return () => {
      subscription.remove()
      pinchActive.set(false)
      if (verticalFrameRef.current !== null) {
        cancelAnimationFrame(verticalFrameRef.current)
      }
    }
  }, [pinchActive])

  return {
    nowMinuteOfDay,
    viewportWidth,
    nativeScrollGesture,
    onScroll: zoom.onScroll,
    onScrollBeginDrag,
    onScrollEndDrag,
    onMomentumScrollBegin,
    onShellWidthChange: zoom.onShellWidthChange,
    onViewportLayout: zoom.onViewportLayout,
    pinchGesture: zoom.pinchGesture,
    pixelsPerHour: zoom.pixelsPerHour,
    requestZoom: zoom.requestZoom,
    isVerticalMovementOwned,
    scrollLocked: zoom.scrollLocked,
    trackNativeTouch,
    scrollRef,
    scrollToOffset,
    scrollToNow,
    settleVertical,
  }
}
