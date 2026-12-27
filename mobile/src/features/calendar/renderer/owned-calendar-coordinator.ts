import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react"
import {
  AppState,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Platform,
} from "react-native"
import { Gesture } from "react-native-gesture-handler"

import {
  type CalendarTimelineMode,
  clockHourAtFocalPoint,
  dayKey,
  minuteOfDayInZone,
  nowAnchoredRawOffset,
  usableViewportCenterY,
} from "@/features/calendar/data"

import {
  type CalendarResizeSnapshot,
  normalizeTimedViewportGeometry,
  replaceCalendarViewportGeometry,
  sameTimedViewportGeometry,
  sameViewportSize,
  type TimedViewportGeometry,
} from "./owned-calendar-resize"
import {
  type CalendarZoomCommand,
  type CalendarZoomSettlement,
  SCROLL_CONTENT_BOTTOM_CLEARANCE,
  useOwnedCalendarZoom,
  type ViewportGeometryChange,
} from "./owned-calendar-zoom"

/** How far (pt) the timeline can rest from the current minute and still be "at now". */
export const TIMELINE_AWAY_FROM_NOW_DISTANCE = 240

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
  /** Android: how much of the viewport's bottom the floating tab bar covers. */
  tabBarCover?: number | undefined
  onVerticalOffsetSettled: (offset: number) => void
  onZoomSettled: (settlement: CalendarZoomSettlement) => void
  /**
   * The settled timeline moved more (`true`) or less (`false`) than
   * {@link TIMELINE_AWAY_FROM_NOW_DISTANCE} from the current minute, measured
   * against the real viewport. Fires only when the answer flips.
   */
  onTimelineAwayFromNowChange?: ((away: boolean) => void) | undefined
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
  tabBarCover,
  onVerticalOffsetSettled,
  onZoomSettled,
  onTimelineAwayFromNowChange,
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
  // A user scroll since the last resize owns the offset; without one, the
  // snapshot's clock anchor does, so repeated resizes never compound a clamp.
  const hasUserScrollSinceResizeRef = useRef(false)
  // The viewport changed size (a rotation, a split view) since it was first
  // measured: automatic insets arriving after that carry a native offset the
  // resize produced, not one the student chose.
  const viewportResizedRef = useRef(false)
  // iOS: a returning offset clamped before the automatic insets were known.
  const pendingInitialOffsetRef = useRef<number | null>(null)
  const awayFromNowRef = useRef<boolean | null>(null)
  const androidUnblockFramesRef = useRef<number[]>([])
  const nowMinuteOfDay = minuteOfDayInZone(currentDate, displayZone)

  /** The usable-centre clock hour of `offset` in the measured viewport. */
  const anchorOf = (
    offset: number,
    geometry: TimedViewportGeometry,
    scale?: number,
  ) =>
    clockHourAtFocalPoint(
      offset,
      usableViewportCenterY(
        geometry.height,
        geometry.topInset,
        geometry.bottomInset,
      ),
      scale ?? zoom.pixelsPerHour.get(),
    )

  const reportAwayFromNow = (offset: number, scale?: number) => {
    const snapshot = resizeSnapshotRef.current
    if (snapshot === null || onTimelineAwayFromNowChange === undefined) return
    const nowOffset = nowAnchoredRawOffset({
      minuteOfDay: nowMinuteOfDay,
      pixelsPerHour: scale ?? zoom.pixelsPerHour.get(),
      geometry: {
        viewportHeight: snapshot.geometry.height,
        topInset: snapshot.geometry.topInset,
        bottomInset: snapshot.geometry.bottomInset,
      },
      contentBottomClearance: SCROLL_CONTENT_BOTTOM_CLEARANCE,
    })
    const away = Math.abs(offset - nowOffset) > TIMELINE_AWAY_FROM_NOW_DISTANCE
    if (away === awayFromNowRef.current) return
    awayFromNowRef.current = away
    onTimelineAwayFromNowChange(away)
  }

  /**
   * Reports the committed offset at the committed scale: mid-pinch, the live
   * scale belongs to a gesture that may still be cancelled, and mixing it
   * with the pre-pinch offset would misreport where the timeline rests.
   */
  const reportCommittedAwayFromNow = () =>
    reportAwayFromNow(
      committedVerticalOffsetRef.current,
      resizeSnapshotRef.current?.pixelsPerHour,
    )

  /**
   * A user action (a scroll, a zoom, Today) settled the timeline at `offset`
   * and `scale` (the live one if omitted): the authoritative position the next resize
   * re-anchors from. A zoom passes its settled scale: by the time its
   * settlement reaches React, a newer pinch may already move the live one.
   */
  const commitUserOffset = (offset: number, scale?: number) => {
    const pixelsPerHour = scale ?? zoom.pixelsPerHour.get()
    committedVerticalOffsetRef.current = offset
    hasUserScrollSinceResizeRef.current = false
    pendingInitialOffsetRef.current = null
    const snapshot = resizeSnapshotRef.current
    if (snapshot !== null)
      resizeSnapshotRef.current = {
        ...snapshot,
        pixelsPerHour,
        rawOffset: offset,
        clockAnchor: anchorOf(offset, snapshot.geometry, pixelsPerHour),
      }
    reportAwayFromNow(offset, pixelsPerHour)
  }

  const onViewportGeometryChange = (geometry: ViewportGeometryChange) => {
    // A newer geometry supersedes the frames still waiting to unblock the
    // previous one's native scroll events.
    cancelAndroidUnblock()
    const previous = resizeSnapshotRef.current
    const resized =
      previous !== null &&
      !sameTimedViewportGeometry(
        previous.geometry,
        normalizeTimedViewportGeometry(geometry),
      )
    // A resize ends a pinch in flight: its scale returns to the baseline
    // before anything below reads it, so the re-anchored offset, the snapshot
    // and the UI thread all agree with the scale React and storage hold. So
    // does the first measurement: a pinch that began before it would
    // otherwise keep a scale React never sees and hold off the initial seek.
    // A pinch already settled is neither active nor started: it survives.
    const pinchAbandoned =
      (previous === null || resized) && zoom.abandonPinchForGeometry()
    // A returning iOS offset belongs to the frame it was clamped in: a
    // rotation or a size change re-anchors from the clock instead.
    if (previous !== null && !sameViewportSize(previous.geometry, geometry)) {
      pendingInitialOffsetRef.current = null
      viewportResizedRef.current = true
    }
    const pixelsPerHour = zoom.pixelsPerHour.get()
    // iOS reports the automatic insets with the first scroll event, so they
    // arrive while the student is dragging. The frame has not moved: keep
    // their offset instead of re-anchoring the clock with a scrollTo mid-drag.
    // A pinch the insets abandoned moved the timeline away from that drag:
    // only the geometry seek below returns it to the baseline and releases
    // the movement claim and the blocked native scroll events.
    if (
      !pinchAbandoned &&
      previous !== null &&
      geometry.rawOffset !== undefined &&
      movementOwnedRef.current &&
      sameViewportSize(previous.geometry, geometry)
    ) {
      const nextGeometry = normalizeTimedViewportGeometry(geometry)
      resizeSnapshotRef.current = {
        ...previous,
        geometry: nextGeometry,
        rawOffset: geometry.rawOffset,
        clockAnchor: anchorOf(geometry.rawOffset, nextGeometry),
      }
      return
    }
    // `previous === null` is the first complete timed-viewport measurement of
    // this mount — the one moment the usable height and the automatic insets
    // exist and no student scroll can be discarded. That is where a fresh
    // timeline seeks the current minute (a returning one keeps its settled
    // offset); every later revision keeps T07's clock-anchor behaviour.
    // A pinch that settled on the UI thread, but whose settlement has not
    // reached React, owns the offset and the scale the UI thread still shows:
    // neither the pre-pinch clock anchor nor a returning iOS offset may
    // rewind it. Its surviving offset re-anchors the clock instead, as its
    // settlement would have.
    const settledSequence = zoom.pinchSettledSequence.get()
    const unacknowledgedSettledPinch =
      settledSequence > settledZoomSequenceRef.current
    const settledPinchOwnsOffset = resized && unacknowledgedSettledPinch
    if (settledPinchOwnsOffset) pendingInitialOffsetRef.current = null
    let rawOffset: number
    let clockAnchor: number | undefined
    const pendingInitialOffset = pendingInitialOffsetRef.current
    if (
      previous !== null &&
      pendingInitialOffset !== null &&
      geometry.bottomInset > 0 &&
      sameViewportSize(previous.geometry, geometry)
    ) {
      // iOS: the returning offset was clamped against a zero bottom inset;
      // the automatic insets have arrived before any drag, so it is whole
      // again, at the same raw offset (the frame has not moved).
      rawOffset = pendingInitialOffset
      clockAnchor = anchorOf(
        pendingInitialOffset,
        normalizeTimedViewportGeometry(geometry),
      )
      pendingInitialOffsetRef.current = null
    } else if (previous !== null) {
      rawOffset = geometry.rawOffset ?? zoom.rawOffset.get()
      // Without a user scroll since the last resize, the live offset may be
      // one a resize clamped, and a native offset arriving with automatic
      // insets after a rotation is no position the student chose: both
      // re-anchor from the preserved clock instead of overwriting it.
      if (
        !settledPinchOwnsOffset &&
        !hasUserScrollSinceResizeRef.current &&
        (geometry.rawOffset === undefined || viewportResizedRef.current)
      )
        clockAnchor = previous.clockAnchor
    } else if (
      unacknowledgedSettledPinch ||
      settledZoomSequenceRef.current > 0
    ) {
      // A zoom that settled before this first measurement reached JS owns the
      // offset at its own scale (whether or not JS already acknowledged it):
      // neither a returning offset nor now-anchor should rewind it.
      rawOffset = zoom.rawOffset.get()
    } else if (preserveInitialVerticalOffset) {
      rawOffset = initialVerticalOffset
      if (Platform.OS === "ios") pendingInitialOffsetRef.current = rawOffset
    } else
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
      clockAnchor,
      contentBottomClearance: SCROLL_CONTENT_BOTTOM_CLEARANCE,
    })
    if (next === previous) {
      // Android blocked native scroll events for this layout; with nothing
      // to seek, they belong to the vertical owner again after the frame.
      if (Platform.OS === "android") releaseCallbacksAfterFrames()
      // iOS blocks them on a resized scroll event; with no geometry seek
      // left to commit, nothing else would release them.
      else if (
        geometryRevision === geometryRevisionRef.current &&
        !zoom.pinchActive.get()
      )
        zoom.verticalCallbacksBlocked.set(false)
      return
    }

    // Invalidate first: it ends any pinch the resize interrupted, so nothing
    // below (nor the Android re-seek after the frame) still sees one.
    const interruptionSequence = zoom.invalidateForGeometry(
      next.geometryRevision,
      next.rawOffset,
      previous !== null || pinchAbandoned,
    )
    if (interruptionSequence !== null)
      handledPinchSequenceRef.current = interruptionSequence
    // A pinch that settled on the UI thread before this resize, but whose
    // settlement has not reached React, is filtered out by revision below:
    // its scale survives on the UI thread (any newer pinch the resize ended
    // returned to it), so the resize commits it with the re-anchored offset.
    // A pinch settled under the previous revision is filtered out: it no
    // longer awaits React (see the foreground exit below).
    settledZoomSequenceRef.current = Math.max(
      settledZoomSequenceRef.current,
      zoom.pinchSequence.get(),
      settledSequence,
    )
    zoom.acknowledgePinchSequence(settledZoomSequenceRef.current)
    // The resize seeks its own offset: a drag or a pinch it interrupted no
    // longer owns vertical movement (their end events are filtered by
    // revision), and the Android re-seek must never wait on them.
    movementOwnedRef.current = false
    cancelVerticalCandidate()
    geometryRevisionRef.current = next.geometryRevision
    resizeSnapshotRef.current = next
    hasUserScrollSinceResizeRef.current = false
    committedVerticalOffsetRef.current = next.rawOffset
    setViewportWidth(next.geometry.width)
    setGeometryRevision(next.geometryRevision)
    reportAwayFromNow(next.rawOffset, next.pixelsPerHour)
    if (unacknowledgedSettledPinch)
      onZoomSettled({
        geometryRevision: next.geometryRevision,
        pixelsPerHour: next.pixelsPerHour,
        rawOffset: next.rawOffset,
        sequence: settledSequence,
        source: "pinch",
      })
  }
  const zoom = useOwnedCalendarZoom({
    initialPixelsPerHour,
    initialRawOffset: initialVerticalOffset,
    tabBarCover,
    onViewportGeometryChange,
    onInteractionInterrupted: () => {
      // Queued by the pinch's start: a resize or a foreground exit may have
      // ended that pinch first, and nothing would release a claim made now.
      // A drag end waiting for its frame is stale either way: a pinch that
      // started and ended before this ran still moved the timeline.
      cancelVerticalCandidate()
      if (!zoom.pinchActive.get()) return
      movementOwnedRef.current = true
    },
    onInteractionFinished: () => {
      movementOwnedRef.current = false
      // Today during the pinch forgot the last answer for its settle to
      // re-report; a cancelled pinch never settles, so report it here.
      if (awayFromNowRef.current === null) reportCommittedAwayFromNow()
    },
    onZoomSettled: (settlement) => {
      if (
        settlement.geometryRevision !== geometryRevisionRef.current ||
        settlement.sequence <= settledZoomSequenceRef.current
      ) {
        return
      }
      settledZoomSequenceRef.current = settlement.sequence
      zoom.acknowledgePinchSequence(settlement.sequence)
      // The zoom moved the timeline: a drag's end still waiting for its
      // frame would rewind it to the pre-zoom offset.
      cancelVerticalCandidate()
      commitUserOffset(settlement.rawOffset, settlement.pixelsPerHour)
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
    seekOnUiThread,
    supersedeZoomReseek,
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
    // A momentum end racing a pinch leaves the pinch its own claim.
    releaseMovementUnlessPinching()
    if (geometryRevision !== geometryRevisionRef.current) return
    if (verticalCallbacksAreBlocked()) return
    cancelVerticalCandidate()
    const nextOffset = event.nativeEvent.contentOffset.y
    commitUserOffset(nextOffset)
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
      // A pinch or a seek that began within the frame owns the offset now.
      // Checked before reading the candidate: observing a pinch that already
      // ended cancels it.
      const interrupted = pinchActive.get() || verticalCallbacksAreBlocked()
      const nextOffset = verticalCandidateRef.current
      verticalCandidateRef.current = null
      if (
        interrupted ||
        nextOffset === null ||
        candidateGeometryRevision !== geometryRevisionRef.current
      ) {
        releaseMovementUnlessPinching()
        return
      }
      commitUserOffset(nextOffset)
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
    supersedeZoomReseek()
    movementOwnedRef.current = true
    hasUserScrollSinceResizeRef.current = true
    pendingInitialOffsetRef.current = null
    cancelVerticalCandidate()
  }

  const onMomentumScrollBegin = () => {
    // A momentum event racing a resize seek or a pinch is stale: claiming
    // movement for it would strand the claim (its end is filtered) and skip
    // the Android seek that unblocks native scroll events.
    if (pinchActive.get() || verticalCallbacksBlocked.get()) return
    movementOwnedRef.current = true
    hasUserScrollSinceResizeRef.current = true
    cancelVerticalCandidate()
  }

  // Today: seek the current minute in the measured viewport, the same anchor
  // a fresh timeline opens on. Before the first measurement there is nothing
  // to anchor; the first measurement itself seeks now.
  const scrollToNow = () => {
    const snapshot = resizeSnapshotRef.current
    if (snapshot === null) return
    if (pinchActive.get()) {
      // The pinch owns the offset; its settle re-reports where it lands,
      // even if that answer matches the last one Today never replaced.
      awayFromNowRef.current = null
      return
    }
    pendingInitialOffsetRef.current = null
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
    commitUserOffset(nextOffset)
    onVerticalOffsetSettled(nextOffset)
  }

  const requestZoom = (command: CalendarZoomCommand) => {
    // A pinch owns the scale until it settles; a command would fight it.
    if (pinchActive.get()) return
    pendingInitialOffsetRef.current = null
    cancelVerticalCandidate()
    // The cancelled drag end was the only thing that would release its
    // claim; the zoom seeks its own offset, as Today does.
    movementOwnedRef.current = false
    zoom.requestZoom(command)
  }

  const isVerticalMovementOwned = () =>
    movementOwnedRef.current || pinchActive.get()

  const cancelAndroidUnblock = () => {
    for (const frame of androidUnblockFramesRef.current)
      cancelAnimationFrame(frame)
    androidUnblockFramesRef.current = []
  }

  /**
   * Unblocks native scroll events once a UI-thread seek has had its frame and
   * the frame after it, in which Android emits the seek's own scroll event.
   * A user drag that already unblocked them, or a pinch, owns them instead.
   */
  const releaseCallbacksAfterFrames = () => {
    cancelAndroidUnblock()
    androidUnblockFramesRef.current.push(
      requestAnimationFrame(() => {
        androidUnblockFramesRef.current.push(
          requestAnimationFrame(() => {
            androidUnblockFramesRef.current = []
            if (!pinchActive.get()) verticalCallbacksBlocked.set(false)
          }),
        )
      }),
    )
  }

  const applyAndroidGeometrySeek = useEffectEvent(() => {
    // A pinch that settled on the UI thread, but whose settlement has not
    // reached React, owns the native offset: seeking the resize snapshot
    // would rewind it to the pre-pinch offset before the settlement drains.
    if (
      pinchActive.get() ||
      movementOwnedRef.current ||
      zoom.pinchSettledSequence.get() > settledZoomSequenceRef.current
    )
      return
    if (resizeSnapshotRef.current !== null)
      seekOnUiThread(resizeSnapshotRef.current.rawOffset)
    releaseCallbacksAfterFrames()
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
    const unblockFrames = androidUnblockFramesRef
    return () => {
      cancelAnimationFrame(frame)
      // A newer revision re-seeks and unblocks for itself: this one's
      // pending unblock would release callbacks before that seek lands.
      for (const unblock of unblockFrames.current) cancelAnimationFrame(unblock)
      unblockFrames.current = []
    }
  }, [geometryRevision, pinchActive, verticalCallbacksBlocked])

  const reportCommittedAwayFromNowEvent = useEffectEvent(
    reportCommittedAwayFromNow,
  )
  const restoreVerticalOffset = useEffectEvent(() => {
    scrollToOffset(committedVerticalOffsetRef.current)
    // Today during a pinch forgot the last answer for its finalize to
    // re-report, and a foreground exit skips that finalize.
    if (awayFromNowRef.current === null) reportCommittedAwayFromNow()
  })
  /**
   * Forgets every in-flight touch. Returns whether a pinch settled on the UI
   * thread but its settlement has not reached React yet: the native offset is
   * already the settled one, and that settlement commits it.
   */
  const forgetInteractions = useEffectEvent(() => {
    // Any settled pinch React has not acknowledged, even one a newer pinch
    // (rolled back below) started after.
    const settlementPending =
      zoom.pinchSettledSequence.get() > settledZoomSequenceRef.current
    resetInteractionState()
    return settlementPending
  })

  // The current minute moved (time passed, another display zone): the same
  // settled offset may now be near now, or away from it.
  useEffect(() => {
    reportCommittedAwayFromNowEvent()
  }, [nowMinuteOfDay, displayZone])
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") return
      // The fingers' end events may never arrive once the app leaves the
      // foreground: a stuck lock would freeze both scroll views on return.
      const settlementPending = forgetInteractions()
      if (verticalFrameRef.current !== null) {
        cancelAnimationFrame(verticalFrameRef.current)
        verticalFrameRef.current = null
      }
      verticalCandidateRef.current = null
      movementOwnedRef.current = false
      // Rewinding a settled pinch would leave its scale at the pre-pinch
      // offset once its settlement commits.
      if (!settlementPending) restoreVerticalOffset()
    })
    return () => {
      subscription.remove()
      pinchActive.set(false)
      if (verticalFrameRef.current !== null) {
        cancelAnimationFrame(verticalFrameRef.current)
      }
      for (const frame of androidUnblockFramesRef.current)
        cancelAnimationFrame(frame)
    }
  }, [pinchActive])

  // The canvas is memoized and its scroll view's props feed a native
  // recognizer: these entry points keep one identity for the mount and call
  // the latest render's handlers, so a page settle or a header update never
  // re-renders the canvas or reconfigures a gesture mid-touch.
  const latest = useRef({
    onViewportGeometryChange,
    settleVertical,
    onScrollEndDrag,
    onScrollBeginDrag,
    onMomentumScrollBegin,
  })
  useLayoutEffect(() => {
    latest.current = {
      onViewportGeometryChange,
      settleVertical,
      onScrollEndDrag,
      onScrollBeginDrag,
      onMomentumScrollBegin,
    }
  })
  const stable = useMemo(
    () => ({
      onViewportGeometryChange: (geometry: ViewportGeometryChange) =>
        latest.current.onViewportGeometryChange(geometry),
      settleVertical: (event: NativeSyntheticEvent<NativeScrollEvent>) =>
        latest.current.settleVertical(event),
      onScrollEndDrag: (event: NativeSyntheticEvent<NativeScrollEvent>) =>
        latest.current.onScrollEndDrag(event),
      onScrollBeginDrag: () => latest.current.onScrollBeginDrag(),
      onMomentumScrollBegin: () => latest.current.onMomentumScrollBegin(),
    }),
    [],
  )

  return {
    nowMinuteOfDay,
    viewportWidth,
    nativeScrollGesture,
    onScroll: zoom.onScroll,
    onViewportGeometryChange: stable.onViewportGeometryChange,
    onScrollBeginDrag: stable.onScrollBeginDrag,
    onScrollEndDrag: stable.onScrollEndDrag,
    onMomentumScrollBegin: stable.onMomentumScrollBegin,
    onShellWidthChange: zoom.onShellWidthChange,
    onViewportLayout: zoom.onViewportLayout,
    pinchGesture: zoom.pinchGesture,
    pixelsPerHour: zoom.pixelsPerHour,
    requestZoom,
    isVerticalMovementOwned,
    scrollLocked: zoom.scrollLocked,
    trackNativeTouch,
    scrollRef,
    scrollToOffset,
    scrollToNow,
    settleVertical: stable.settleVertical,
  }
}
