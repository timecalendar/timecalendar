import { act, renderHook } from "@testing-library/react-native"
import { Platform } from "react-native"
import { PointerType, State } from "react-native-gesture-handler"
import * as Reanimated from "react-native-reanimated"
import type * as Worklets from "react-native-worklets"

import { useOwnedCalendarZoom } from "./owned-calendar-zoom"

const pinchEvent = (scale = 1, focalY = 250, numberOfPointers = 2) => ({
  handlerTag: 1,
  state: State.ACTIVE,
  oldState: State.BEGAN,
  pointerType: PointerType.TOUCH,
  numberOfPointers,
  focalX: 160,
  focalY,
  scale,
  velocity: 0,
})

describe("calendar zoom settlement", () => {
  const scrollTo = jest.fn()
  const props = {
    initialPixelsPerHour: 60,
    initialRawOffset: 300,
    onZoomSettled: jest.fn(),
    onViewportGeometryChange: jest.fn(),
    onInteractionInterrupted: jest.fn(),
    onInteractionFinished: jest.fn(),
  }

  beforeEach(() => {
    jest.clearAllMocks()
    jest.spyOn(Reanimated, "useAnimatedRef").mockReturnValue({
      current: { scrollTo },
    } as unknown as ReturnType<typeof Reanimated.useAnimatedRef>)
  })

  afterEach(() => jest.restoreAllMocks())

  it.each([0, 1])(
    "keeps the last two-finger anchor when a release update has %i fingers",
    async (remainingFingers) => {
      const { result } = await renderHook(useOwnedCalendarZoom, {
        initialProps: { ...props, initialRawOffset: 480 },
      })
      const { handlers } = result.current.pinchGesture
      await act(async () => {
        handlers.onBegin?.(pinchEvent())
        handlers.onStart?.(pinchEvent())
        handlers.onUpdate?.(pinchEvent(1.5))
      })
      expect(result.current.rawOffset.get()).toBe(845)

      await act(async () => {
        handlers.onUpdate?.(pinchEvent(1.5, 520, remainingFingers))
        handlers.onEnd?.(pinchEvent(1.5, 520, remainingFingers), true)
        handlers.onFinalize?.(pinchEvent(1.5, 520, remainingFingers), true)
      })

      expect(result.current.rawOffset.get()).toBe(845)
      expect(result.current.pixelsPerHour.get()).toBe(90)
      expect(props.onZoomSettled).toHaveBeenCalledTimes(1)
      expect(props.onZoomSettled).toHaveBeenCalledWith(
        expect.objectContaining({ rawOffset: 845, pixelsPerHour: 90 }),
      )
    },
  )

  it("scrolls the end of the day clear of the floating tab bar, and says when its height changed", async () => {
    const { result, rerender } = await renderHook(useOwnedCalendarZoom, {
      initialProps: { ...props, tabBarCover: 98 },
    })
    await act(async () =>
      result.current.onViewportLayout({
        nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 600 } },
      } as Parameters<typeof result.current.onViewportLayout>[0]),
    )
    expect(props.onViewportGeometryChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ bottomInset: 98 }),
    )
    await act(async () => result.current.scrollToOffset(10_000))
    const end = result.current.rawOffset.get()
    props.onViewportGeometryChange.mockClear()

    await rerender({ ...props, tabBarCover: 122 })
    expect(props.onViewportGeometryChange.mock.calls).toEqual([
      [{ width: 390, height: 600, topInset: 0, bottomInset: 122 }],
    ])
    await act(async () => result.current.scrollToOffset(10_000))
    expect(result.current.rawOffset.get()).toBe(end + 24)
  })

  it("lets a one-finger gesture finish without restoring an old pinch baseline", async () => {
    const { result } = await renderHook(useOwnedCalendarZoom, {
      initialProps: props,
    })
    const { handlers } = result.current.pinchGesture
    await act(async () => handlers.onBegin?.(pinchEvent(1, 250, 1)))

    expect(result.current.verticalCallbacksBlocked.get()).toBe(false)
    expect(result.current.scrollLocked.get()).toBe(false)
    await act(async () => {
      result.current.rawOffset.set(720)
      handlers.onFinalize?.(pinchEvent(1, 250, 0), false)
    })

    expect(result.current.rawOffset.get()).toBe(720)
    expect(props.onInteractionInterrupted).not.toHaveBeenCalled()
    expect(props.onInteractionFinished).not.toHaveBeenCalled()
    expect(props.onZoomSettled).not.toHaveBeenCalled()
  })

  it("lets a second pinch finish when the first one's settlement reaches React mid-gesture", async () => {
    const { result, rerender } = await renderHook(useOwnedCalendarZoom, {
      initialProps: props,
    })
    const { handlers } = result.current.pinchGesture
    await act(async () => {
      handlers.onBegin?.(pinchEvent())
      handlers.onStart?.(pinchEvent())
      handlers.onUpdate?.(pinchEvent(1.5))
      handlers.onEnd?.(pinchEvent(1.5), true)
      handlers.onFinalize?.(pinchEvent(1.5), true)
      handlers.onBegin?.(pinchEvent())
      handlers.onStart?.(pinchEvent())
      handlers.onUpdate?.(pinchEvent(1.2))
    })
    expect(result.current.pixelsPerHour.get()).toBe(108)

    // The first pinch's acknowledgement lands while the second is held.
    await rerender({ ...props, initialPixelsPerHour: 90, initialRawOffset: 1 })
    expect(result.current.pixelsPerHour.get()).toBe(108)
    expect(result.current.pinchActive.get()).toBe(true)

    await act(async () => {
      handlers.onEnd?.(pinchEvent(1.2), true)
      handlers.onFinalize?.(pinchEvent(1.2), true)
    })
    expect(props.onInteractionFinished).toHaveBeenCalledTimes(2)
    expect(props.onZoomSettled).toHaveBeenLastCalledWith(
      expect.objectContaining({ pixelsPerHour: 108 }),
    )
    expect(result.current.verticalCallbacksBlocked.get()).toBe(false)
  })

  it("keeps a second pinch that settled before the first one's acknowledgement commits", async () => {
    // `scheduleOnRN` callbacks queued on the UI thread, run when flushed.
    const queued: (() => void)[] = []
    jest
      .spyOn(
        jest.requireMock<typeof Worklets>("react-native-worklets"),
        "scheduleOnRN",
      )
      .mockImplementation(((fn: (...args: unknown[]) => void, ...args) => {
        queued.push(() => fn(...args))
      }) as typeof Worklets.scheduleOnRN)
    const flush = async () =>
      act(async () => {
        for (const run of queued.splice(0)) run()
      })
    const { result, rerender } = await renderHook(useOwnedCalendarZoom, {
      initialProps: props,
    })
    const { handlers } = result.current.pinchGesture
    await act(async () => {
      handlers.onBegin?.(pinchEvent())
      handlers.onStart?.(pinchEvent())
      handlers.onUpdate?.(pinchEvent(1.5))
      handlers.onEnd?.(pinchEvent(1.5), true)
      handlers.onFinalize?.(pinchEvent(1.5), true)
    })
    // The first settlement reaches JS; its React commit is still pending.
    await flush()
    expect(props.onZoomSettled).toHaveBeenLastCalledWith(
      expect.objectContaining({ pixelsPerHour: 90, sequence: 1 }),
    )
    // A second pinch starts, settles and finalizes on the UI thread first.
    await act(async () => {
      handlers.onBegin?.(pinchEvent())
      handlers.onStart?.(pinchEvent())
      handlers.onUpdate?.(pinchEvent(1.2))
      handlers.onEnd?.(pinchEvent(1.2), true)
      handlers.onFinalize?.(pinchEvent(1.2), true)
    })
    expect(result.current.pixelsPerHour.get()).toBe(108)
    expect(result.current.pinchActive.get()).toBe(false)
    const secondOffset = result.current.rawOffset.get()
    scrollTo.mockClear()

    // The first pinch's acknowledgement commits after the second settled.
    await rerender({ ...props, initialPixelsPerHour: 90, initialRawOffset: 1 })

    expect(result.current.pixelsPerHour.get()).toBe(108)
    expect(result.current.rawOffset.get()).toBe(secondOffset)
    expect(scrollTo).not.toHaveBeenCalled()

    // The second settlement reaches JS and commits its own scale.
    await flush()
    expect(props.onZoomSettled).toHaveBeenLastCalledWith(
      expect.objectContaining({ pixelsPerHour: 108, sequence: 2 }),
    )
    await rerender({
      ...props,
      initialPixelsPerHour: 108,
      initialRawOffset: secondOffset,
    })
    expect(result.current.pixelsPerHour.get()).toBe(108)
    expect(scrollTo).not.toHaveBeenCalled()
  })

  it("ignores sub-point viewport noise in scroll events", async () => {
    const { result } = await renderHook(useOwnedCalendarZoom, {
      initialProps: props,
    })
    const scroll = (width: number, height: number, bottom = 0) =>
      (result.current.onScroll as unknown as (event: object) => void)({
        contentOffset: { x: 0, y: 200 },
        contentInset: { top: 0, bottom, left: 0, right: 0 },
        layoutMeasurement: { width, height },
      })
    await act(async () => {
      result.current.onViewportLayout({
        nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 700 } },
      } as Parameters<typeof result.current.onViewportLayout>[0])
    })
    props.onViewportGeometryChange.mockClear()

    await act(async () => scroll(390.33, 699.67))
    expect(props.onViewportGeometryChange).not.toHaveBeenCalled()
    await act(async () => scroll(390, 700, 83))
    expect(props.onViewportGeometryChange).toHaveBeenCalledTimes(1)
  })

  it("restores the active pinch baseline on cancellation", async () => {
    const { result } = await renderHook(useOwnedCalendarZoom, {
      initialProps: props,
    })
    const { handlers } = result.current.pinchGesture
    await act(async () => {
      handlers.onBegin?.(pinchEvent())
      result.current.rawOffset.set(480)
      handlers.onStart?.(pinchEvent())
      handlers.onUpdate?.(pinchEvent(1.5))
      handlers.onEnd?.(pinchEvent(), false)
      handlers.onFinalize?.(pinchEvent(), false)
    })

    expect(result.current.rawOffset.get()).toBe(480)
    expect(result.current.pixelsPerHour.get()).toBe(60)
    expect(props.onZoomSettled).not.toHaveBeenCalled()
    expect(props.onInteractionFinished).toHaveBeenCalledTimes(1)
  })

  it("keeps a completed pinch when iOS finalizes after the last finger lifts", async () => {
    const { result } = await renderHook(useOwnedCalendarZoom, {
      initialProps: { ...props, initialRawOffset: 480 },
    })
    const { handlers } = result.current.pinchGesture
    await act(async () => {
      handlers.onStart?.(pinchEvent())
      handlers.onUpdate?.(pinchEvent(1.5))
      handlers.onEnd?.(pinchEvent(1.5, 520, 0), true)
      handlers.onFinalize?.(pinchEvent(1.5, 520, 0), false)
    })

    expect(result.current.pixelsPerHour.get()).toBe(90)
    expect(result.current.rawOffset.get()).toBe(845)
    expect(props.onZoomSettled).toHaveBeenCalledTimes(1)
  })

  it("accepts the last two-pointer iOS update after a one-pointer release update", async () => {
    const { result } = await renderHook(useOwnedCalendarZoom, {
      initialProps: { ...props, initialRawOffset: 480 },
    })
    const { handlers } = result.current.pinchGesture
    await act(async () => {
      handlers.onStart?.(pinchEvent())
      handlers.onUpdate?.(pinchEvent(1.4))
      handlers.onUpdate?.(pinchEvent(1.8, 520, 1))
    })
    expect(result.current.pixelsPerHour.get()).toBe(84)

    await act(async () => {
      handlers.onUpdate?.(pinchEvent(1.5, 250, 2))
      handlers.onEnd?.(pinchEvent(1.5, 250, 0), true)
      handlers.onFinalize?.(pinchEvent(1.5, 250, 0), true)
    })
    expect(result.current.pixelsPerHour.get()).toBe(90)
    expect(props.onZoomSettled).toHaveBeenCalledWith(
      expect.objectContaining({ pixelsPerHour: 90, rawOffset: 845 }),
    )
  })

  it.each([0, 2])(
    "tracks a moving focal point for an active pinch starting with %i pointers",
    async (pointers) => {
      const { result } = await renderHook(useOwnedCalendarZoom, {
        initialProps: { ...props, initialRawOffset: 480 },
      })
      const { handlers } = result.current.pinchGesture
      await act(async () => {
        handlers.onStart?.(pinchEvent(1, 250, pointers))
        handlers.onUpdate?.(pinchEvent(1.5, 280, pointers))
      })

      expect((result.current.rawOffset.get() + 280) / 90).toBeCloseTo(
        (480 + 250) / 60,
      )
    },
  )

  it("rolls a pinch a resize interrupts back to its baseline scale on the UI thread", async () => {
    const { result } = await renderHook(useOwnedCalendarZoom, {
      initialProps: props,
    })
    const { handlers } = result.current.pinchGesture
    await act(async () => {
      handlers.onStart?.(pinchEvent())
      handlers.onUpdate?.(pinchEvent(1.5))
      result.current.invalidateForGeometry(1, 600, true)
      handlers.onEnd?.(pinchEvent(), false)
      handlers.onFinalize?.(pinchEvent(), false)
    })

    // The settle is filtered by revision, so React and storage keep 60:
    // the UI thread must not stay at the pinch's 90.
    expect(result.current.rawOffset.get()).toBe(600)
    expect(result.current.pixelsPerHour.get()).toBe(60)
    expect(result.current.pinchActive.get()).toBe(false)
    expect(result.current.scrollLocked.get()).toBe(false)
    expect(props.onZoomSettled).not.toHaveBeenCalled()
  })

  it("restores a pinch a rotation abandons to its unclamped baseline offset", async () => {
    // Landscape: 350 pt of viewport at 60 pt/h ends the day at 1090 (late
    // evening). Portrait's 800 pt viewport would clamp that to 640.
    let abandonedAt: number | undefined
    const onViewportGeometryChange = jest.fn(() => {
      if (result.current.abandonPinchForGeometry())
        abandonedAt = result.current.rawOffset.get()
    })
    const { result } = await renderHook(useOwnedCalendarZoom, {
      initialProps: {
        ...props,
        initialRawOffset: 1090,
        onViewportGeometryChange,
      },
    })
    const layout = (width: number, height: number) =>
      result.current.onViewportLayout({
        nativeEvent: { layout: { x: 0, y: 0, width, height } },
      } as Parameters<typeof result.current.onViewportLayout>[0])
    await act(async () => layout(800, 350))
    const { handlers } = result.current.pinchGesture
    await act(async () => {
      handlers.onBegin?.(pinchEvent())
      handlers.onStart?.(pinchEvent())
      handlers.onUpdate?.(pinchEvent(0.8))
    })
    expect(result.current.pixelsPerHour.get()).toBe(48)

    // The rotation lands mid-pinch: the layout already holds the portrait
    // height when the coordinator abandons the pinch.
    await act(async () => layout(390, 800))

    expect(abandonedAt).toBe(1090)
    expect(result.current.pixelsPerHour.get()).toBe(60)
    expect(result.current.pinchActive.get()).toBe(false)
  })

  it("ignores a zoom command while a pinch owns the scale", async () => {
    const { result } = await renderHook(useOwnedCalendarZoom, {
      initialProps: props,
    })
    const { handlers } = result.current.pinchGesture
    await act(async () => {
      handlers.onStart?.(pinchEvent())
      handlers.onUpdate?.(pinchEvent(1.5))
    })
    await act(async () => result.current.requestZoom("in"))

    expect(result.current.pixelsPerHour.get()).toBe(90)
    expect(props.onZoomSettled).not.toHaveBeenCalled()
  })

  it("keeps the native bottom-inset offset when a scroll settlement returns through props", async () => {
    const { result, rerender } = await renderHook(useOwnedCalendarZoom, {
      initialProps: props,
    })
    // 24 hours at 60 px/hour, a 500 px viewport, and 80 px of tab-bar clearance.
    const bottomOffset = 1440 - 500 + 80
    await act(async () => result.current.rawOffset.set(bottomOffset))
    scrollTo.mockClear()

    await rerender({ ...props, initialRawOffset: bottomOffset })

    expect(result.current.rawOffset.get()).toBe(bottomOffset)
    expect(scrollTo).not.toHaveBeenCalled()
  })

  it("does not rewind live motion when an older scroll settlement arrives", async () => {
    const { result, rerender } = await renderHook(useOwnedCalendarZoom, {
      initialProps: props,
    })
    await act(async () => result.current.rawOffset.set(1020))
    scrollTo.mockClear()

    await rerender({ ...props, initialRawOffset: 980 })

    expect(result.current.rawOffset.get()).toBe(1020)
    expect(scrollTo).not.toHaveBeenCalled()
  })

  it("does not replay the live zoom when its settlement returns through props", async () => {
    const { result, rerender } = await renderHook(useOwnedCalendarZoom, {
      initialProps: props,
    })
    await act(async () => result.current.requestZoom("in"))
    const offset = result.current.rawOffset.get()
    scrollTo.mockClear()

    await rerender({
      ...props,
      initialPixelsPerHour: 70,
      initialRawOffset: offset,
    })

    expect(result.current.pixelsPerHour.get()).toBe(70)
    expect(result.current.rawOffset.get()).toBe(offset)
    expect(scrollTo).not.toHaveBeenCalled()
  })

  it("preserves automatic current-time positioning when unchanged settled props return", async () => {
    const initialProps = { ...props, initialRawOffset: 0 }
    const { result, rerender } = await renderHook(useOwnedCalendarZoom, {
      initialProps,
    })
    await act(async () => result.current.invalidateForGeometry(1, 570, false))
    scrollTo.mockClear()

    await rerender({ ...initialProps })

    expect(result.current.rawOffset.get()).toBe(570)
    expect(scrollTo).not.toHaveBeenCalled()
  })

  it("keeps initial offsets before viewport and automatic insets are measured", async () => {
    const { result } = await renderHook(useOwnedCalendarZoom, {
      initialProps: { ...props, initialRawOffset: -64 },
    })
    expect(scrollTo).toHaveBeenLastCalledWith({ y: -64, animated: false })
    expect(result.current.rawOffset.get()).toBe(-64)
  })

  it("bounds focus and restoration commands using live zoom and automatic insets", async () => {
    const { result } = await renderHook(useOwnedCalendarZoom, {
      initialProps: props,
    })
    await act(async () =>
      result.current.onScroll({
        nativeEvent: {
          contentOffset: { x: 0, y: 300 },
          layoutMeasurement: { width: 320, height: 500 },
          contentInset: { top: 44, bottom: 80 },
        },
      } as never),
    )
    for (const [scale, requested, expected] of [
      [60, 1343, 1020],
      [80, 1823, 1500],
      [40, 900, 540],
      [40, -999, -44],
      [40, -20, -20],
      [40, Number.NaN, -44],
    ]) {
      await act(async () => {
        result.current.pixelsPerHour.set(scale!)
        result.current.scrollToOffset(requested!)
      })
      expect(scrollTo).toHaveBeenLastCalledWith({
        y: expected,
        animated: false,
      })
      expect(result.current.rawOffset.get()).toBe(expected)
    }
  })

  it("cancels to a bounded baseline even when pinch starts during native overscroll", async () => {
    const { result } = await renderHook(useOwnedCalendarZoom, {
      initialProps: props,
    })
    await act(async () =>
      result.current.onScroll({
        nativeEvent: {
          contentOffset: { x: 0, y: 1100 },
          layoutMeasurement: { width: 320, height: 500 },
          contentInset: { top: 44, bottom: 80 },
        },
      } as never),
    )
    const { handlers } = result.current.pinchGesture
    await act(async () => {
      handlers.onStart?.(pinchEvent())
      handlers.onUpdate?.(pinchEvent(1.5))
      handlers.onFinalize?.(pinchEvent(1.5), false)
    })
    expect(result.current.pixelsPerHour.get()).toBe(60)
    expect(result.current.rawOffset.get()).toBe(1020)
    expect(props.onZoomSettled).not.toHaveBeenCalled()
  })

  it("applies an external zoom preference", async () => {
    const { result, rerender } = await renderHook(useOwnedCalendarZoom, {
      initialProps: props,
    })

    await rerender({ ...props, initialPixelsPerHour: 90 })

    expect(result.current.pixelsPerHour.get()).toBe(90)
  })

  describe("audit fixes (Brick A)", () => {
    type TouchHandlers = {
      onTouchesDown: (event: object, manager?: object) => void
      onTouchesUp: (event: object, manager?: object) => void
      onTouchesCancelled: (event: object, manager?: object) => void
    }
    const touches = (gesture: { handlers: unknown }) =>
      gesture.handlers as TouchHandlers

    it("unlocks scrolling after a two-finger tap that never starts the pinch", async () => {
      const { result } = await renderHook(useOwnedCalendarZoom, {
        initialProps: props,
      })
      const pinch = touches(result.current.pinchGesture)

      await act(async () => pinch.onTouchesDown({ numberOfTouches: 2 }))
      expect(result.current.scrollLocked.get()).toBe(true)
      // One finger lifts: still a touch on the pinch.
      await act(async () => pinch.onTouchesUp({ numberOfTouches: 1 }))
      expect(result.current.scrollLocked.get()).toBe(true)
      await act(async () => pinch.onTouchesUp({ numberOfTouches: 0 }))
      expect(result.current.scrollLocked.get()).toBe(false)

      await act(async () => pinch.onTouchesDown({ numberOfTouches: 2 }))
      await act(async () => pinch.onTouchesCancelled({ numberOfTouches: 0 }))
      expect(result.current.scrollLocked.get()).toBe(false)
    })

    it("keeps the lock while a started pinch owns the fingers", async () => {
      const { result } = await renderHook(useOwnedCalendarZoom, {
        initialProps: props,
      })
      const { handlers } = result.current.pinchGesture
      await act(async () => {
        touches(result.current.pinchGesture).onTouchesDown({
          numberOfTouches: 2,
        })
        handlers.onStart?.(pinchEvent())
        touches(result.current.pinchGesture).onTouchesUp({
          numberOfTouches: 0,
        })
      })
      expect(result.current.scrollLocked.get()).toBe(true)
    })

    it("forgets every in-flight touch on reset", async () => {
      const { result } = await renderHook(useOwnedCalendarZoom, {
        initialProps: props,
      })
      await act(async () => {
        result.current.pinchGesture.handlers.onStart?.(pinchEvent())
        result.current.trackNativeTouch("vertical", true)
        result.current.trackNativeTouch("horizontal", true)
      })
      expect(result.current.scrollLocked.get()).toBe(true)

      await act(async () => result.current.resetInteractionState())

      expect(result.current.pinchActive.get()).toBe(false)
      expect(result.current.scrollLocked.get()).toBe(false)
      expect(result.current.verticalCallbacksBlocked.get()).toBe(false)
      // With no touch remembered, a later release has nothing to wait for.
      await act(async () => {
        touches(result.current.pinchGesture).onTouchesDown({
          numberOfTouches: 2,
        })
        touches(result.current.pinchGesture).onTouchesUp({
          numberOfTouches: 0,
        })
      })
      expect(result.current.scrollLocked.get()).toBe(false)
    })

    it("seeks a programmatic target that native scroll events cannot redirect", async () => {
      let react: ((next: number, previous: number | null) => void) | undefined
      jest
        .spyOn(Reanimated, "useAnimatedReaction")
        .mockImplementation((_prepare, reaction) => {
          react = reaction as typeof react
        })
      const nativeScrollTo = jest
        .spyOn(Reanimated, "scrollTo")
        .mockImplementation(() => undefined)
      const { result } = await renderHook(useOwnedCalendarZoom, {
        initialProps: props,
      })

      await act(async () => {
        result.current.invalidateForGeometry(1, 600, false)
      })
      expect(result.current.scrollTargetOffset.get()).toBe(600)
      // A native scroll event arrives before the seek's frame runs.
      await act(async () => {
        result.current.verticalCallbacksBlocked.set(false)
        ;(result.current.onScroll as unknown as (event: object) => void)({
          contentOffset: { x: 0, y: 120 },
          contentInset: { top: 0, bottom: 0, left: 0, right: 0 },
          layoutMeasurement: { width: 0, height: 0 },
        })
      })
      expect(result.current.rawOffset.get()).toBe(120)

      react?.(1, 0)
      expect(nativeScrollTo).toHaveBeenLastCalledWith(
        expect.anything(),
        0,
        600,
        false,
      )
    })

    it("blocks native scroll callbacks for the first geometry seek too", async () => {
      const { result } = await renderHook(useOwnedCalendarZoom, {
        initialProps: props,
      })
      expect(result.current.verticalCallbacksBlocked.get()).toBe(false)

      await act(async () => {
        result.current.invalidateForGeometry(1, 600, false)
      })

      expect(result.current.verticalCallbacksBlocked.get()).toBe(true)
    })

    it("ignores collapsed viewport measurements", async () => {
      const { result } = await renderHook(useOwnedCalendarZoom, {
        initialProps: props,
      })
      const layout = (width: number, height: number) =>
        result.current.onViewportLayout({
          nativeEvent: { layout: { x: 0, y: 0, width, height } },
        } as Parameters<typeof result.current.onViewportLayout>[0])
      const scroll = (width: number, height: number) =>
        (result.current.onScroll as unknown as (event: object) => void)({
          contentOffset: { x: 0, y: 200 },
          contentInset: { top: 0, bottom: 83, left: 0, right: 0 },
          layoutMeasurement: { width, height },
        })

      await act(async () => {
        layout(0, 700)
        layout(390, 0)
        scroll(0, 0)
        scroll(390, 0)
      })
      expect(props.onViewportGeometryChange).not.toHaveBeenCalled()

      await act(async () => layout(390, 700))
      expect(props.onViewportGeometryChange).toHaveBeenCalledTimes(1)
    })

    it("keeps the pinch across re-renders with new callbacks", async () => {
      const { result, rerender } = await renderHook(useOwnedCalendarZoom, {
        initialProps: props,
      })
      const { pinchGesture, trackNativeTouch } = result.current
      const onZoomSettled = jest.fn()

      await rerender({ ...props, onZoomSettled })
      expect(result.current.pinchGesture).toBe(pinchGesture)
      expect(result.current.trackNativeTouch).toBe(trackNativeTouch)

      const { handlers } = result.current.pinchGesture
      await act(async () => {
        handlers.onStart?.(pinchEvent())
        handlers.onUpdate?.(pinchEvent(1.5))
        handlers.onEnd?.(pinchEvent(1.5), true)
      })
      // The stable pinch reaches the latest callback.
      expect(onZoomSettled).toHaveBeenCalledTimes(1)
      expect(props.onZoomSettled).not.toHaveBeenCalled()
    })

    it("ignores stale Android ScrollView layoutMeasurement width after onShellWidthChange", async () => {
      const originalOs = Platform.OS
      Object.defineProperty(Platform, "OS", {
        value: "android",
        configurable: true,
      })
      try {
        const { result } = await renderHook(useOwnedCalendarZoom, {
          initialProps: props,
        })
        await act(async () => {
          result.current.onShellWidthChange(363)
          result.current.onViewportLayout({
            nativeEvent: { layout: { x: 0, y: 0, width: 363, height: 648 } },
          } as Parameters<typeof result.current.onViewportLayout>[0])
          result.current.onShellWidthChange(411)
        })
        props.onViewportGeometryChange.mockClear()

        // Stale onScroll carrying the pre-inset-clear width (363) must not
        // rewind viewportWidth back from 411.
        await act(async () => {
          ;(result.current.onScroll as unknown as (event: object) => void)({
            contentOffset: { x: 0, y: 900 },
            contentInset: { top: 0, bottom: 0, left: 0, right: 0 },
            layoutMeasurement: { width: 363, height: 648 },
          })
        })
        expect(props.onViewportGeometryChange).not.toHaveBeenCalled()
        expect(result.current.rawOffset.get()).toBe(900)

        // Android resize-clamp onScroll emitted before onViewportLayout (height
        // already changed from 648 to 160) must not overwrite rawOffset.
        await act(async () => {
          ;(result.current.onScroll as unknown as (event: object) => void)({
            contentOffset: { x: 0, y: 810 },
            contentInset: { top: 0, bottom: 0, left: 0, right: 0 },
            layoutMeasurement: { width: 866, height: 160 },
          })
        })
        expect(result.current.rawOffset.get()).toBe(900)
      } finally {
        Object.defineProperty(Platform, "OS", {
          value: originalOs,
          configurable: true,
        })
      }
    })
  })

  describe("audit fixes (pass 2)", () => {
    const withOs = async (os: "ios" | "android", run: () => Promise<void>) => {
      const originalOs = Platform.OS
      Object.defineProperty(Platform, "OS", { value: os, configurable: true })
      try {
        await run()
      } finally {
        Object.defineProperty(Platform, "OS", {
          value: originalOs,
          configurable: true,
        })
      }
    }
    const scroll = (
      result: { current: ReturnType<typeof useOwnedCalendarZoom> },
      y: number,
      height: number,
      bottom = 0,
    ) =>
      (result.current.onScroll as unknown as (event: object) => void)({
        contentOffset: { x: 0, y },
        contentInset: { top: 0, bottom, left: 0, right: 0 },
        layoutMeasurement: { width: 390, height },
      })

    it("rolls a pinch the app left mid-gesture back to its baseline", async () => {
      const { result } = await renderHook(useOwnedCalendarZoom, {
        initialProps: props,
      })
      const { handlers } = result.current.pinchGesture
      await act(async () => {
        handlers.onStart?.(pinchEvent())
        handlers.onUpdate?.(pinchEvent(1.5))
      })
      expect(result.current.pixelsPerHour.get()).toBe(90)

      await act(async () => result.current.resetInteractionState())

      expect(result.current.pixelsPerHour.get()).toBe(60)
      expect(result.current.rawOffset.get()).toBe(300)
      expect(result.current.scrollTargetOffset.get()).toBe(300)
      expect(result.current.pinchActive.get()).toBe(false)
    })

    it("keeps a settled pinch when the app leaves before its finalize", async () => {
      const { result } = await renderHook(useOwnedCalendarZoom, {
        initialProps: props,
      })
      const { handlers } = result.current.pinchGesture
      await act(async () => {
        handlers.onStart?.(pinchEvent())
        handlers.onUpdate?.(pinchEvent(1.5))
        handlers.onEnd?.(pinchEvent(1.5), true)
      })
      await act(async () => result.current.resetInteractionState())
      expect(result.current.pixelsPerHour.get()).toBe(90)
    })

    it("reaches the latest geometry callback without re-creating the scroll handler", async () => {
      await withOs("ios", async () => {
        const { result, rerender } = await renderHook(useOwnedCalendarZoom, {
          initialProps: props,
        })
        const onViewportGeometryChange = jest.fn()
        await rerender({ ...props, onViewportGeometryChange })
        await act(async () => scroll(result, 100, 600))
        expect(onViewportGeometryChange).toHaveBeenCalledTimes(1)
        expect(props.onViewportGeometryChange).not.toHaveBeenCalled()
      })
    })

    it("never re-anchors an iOS resize from the frame's clamped offset", async () => {
      await withOs("ios", async () => {
        const { result } = await renderHook(useOwnedCalendarZoom, {
          initialProps: props,
        })
        await act(async () => scroll(result, 700, 600))
        expect(result.current.rawOffset.get()).toBe(700)
        props.onViewportGeometryChange.mockClear()

        // Rotating: the new, shorter frame arrives with an offset already
        // clamped against its bounds.
        await act(async () => scroll(result, 650, 300))
        expect(props.onViewportGeometryChange).toHaveBeenCalledWith({
          width: 390,
          height: 300,
          topInset: 0,
          bottomInset: 0,
        })
        expect(result.current.rawOffset.get()).toBe(700)

        // The coordinator's re-anchor commits and releases scroll events.
        await act(async () =>
          result.current.verticalCallbacksBlocked.set(false),
        )
        // Automatic insets on the same frame (mid-drag) keep their offset.
        await act(async () => scroll(result, 640, 300, 34))
        expect(props.onViewportGeometryChange).toHaveBeenLastCalledWith(
          expect.objectContaining({ rawOffset: 640, bottomInset: 34 }),
        )
      })
    })

    it("blocks iOS scroll callbacks from a resized frame until JS re-anchors", async () => {
      await withOs("ios", async () => {
        const { result } = await renderHook(useOwnedCalendarZoom, {
          initialProps: props,
        })
        await act(async () => scroll(result, 700, 600))
        expect(result.current.rawOffset.get()).toBe(700)

        // Rotating: the resized frame's scroll event blocks the next ones.
        await act(async () => scroll(result, 650, 300))
        expect(result.current.verticalCallbacksBlocked.get()).toBe(true)

        // UIKit adjusts the new frame (an automatic inset) before JS drains
        // the geometry change: its clamped offset must not land.
        await act(async () => scroll(result, 420, 300))
        expect(result.current.rawOffset.get()).toBe(700)
      })
    })

    it("blocks Android scroll callbacks before a resized layout lands", async () => {
      await withOs("android", async () => {
        const { result } = await renderHook(useOwnedCalendarZoom, {
          initialProps: props,
        })
        const layout = (width: number, height: number) =>
          result.current.onViewportLayout({
            nativeEvent: { layout: { x: 0, y: 0, width, height } },
          } as Parameters<typeof result.current.onViewportLayout>[0])
        await act(async () => layout(411, 640))
        let blockedDuringCallback: boolean | undefined
        props.onViewportGeometryChange.mockImplementation(() => {
          blockedDuringCallback = result.current.verticalCallbacksBlocked.get()
        })
        await act(async () => layout(866, 300))
        expect(blockedDuringCallback).toBe(true)
      })
    })

    it("prefers a fresh Android layout width over a shell width from the other orientation", async () => {
      await withOs("android", async () => {
        const { result } = await renderHook(useOwnedCalendarZoom, {
          initialProps: props,
        })
        await act(async () => {
          result.current.onShellWidthChange(866)
          result.current.onViewportLayout({
            nativeEvent: { layout: { x: 0, y: 0, width: 411, height: 640 } },
          } as Parameters<typeof result.current.onViewportLayout>[0])
        })
        expect(props.onViewportGeometryChange).toHaveBeenLastCalledWith(
          expect.objectContaining({ width: 411, height: 640 }),
        )
      })
    })

    it("never rewinds an Android landscape layout to a stale portrait shell width", async () => {
      await withOs("android", async () => {
        const { result } = await renderHook(useOwnedCalendarZoom, {
          initialProps: props,
        })
        await act(async () => {
          result.current.onShellWidthChange(411)
          result.current.onViewportLayout({
            nativeEvent: { layout: { x: 0, y: 0, width: 411, height: 640 } },
          } as Parameters<typeof result.current.onViewportLayout>[0])
        })
        // Rotated: the ScrollView lays out first, the shell has not yet.
        await act(async () => {
          result.current.onViewportLayout({
            nativeEvent: { layout: { x: 0, y: 0, width: 818, height: 300 } },
          } as Parameters<typeof result.current.onViewportLayout>[0])
        })
        expect(props.onViewportGeometryChange).toHaveBeenLastCalledWith(
          expect.objectContaining({ width: 818, height: 300 }),
        )
      })
    })

    it("lets an Android shell width win only by a display-cutout inset", async () => {
      await withOs("android", async () => {
        const { result } = await renderHook(useOwnedCalendarZoom, {
          initialProps: props,
        })
        await act(async () => {
          result.current.onShellWidthChange(866)
          result.current.onViewportLayout({
            nativeEvent: { layout: { x: 0, y: 0, width: 818, height: 300 } },
          } as Parameters<typeof result.current.onViewportLayout>[0])
        })
        expect(props.onViewportGeometryChange).toHaveBeenLastCalledWith(
          expect.objectContaining({ width: 866, height: 300 }),
        )
      })
    })

    it("keeps onViewportLayout's identity across renders with new callbacks", async () => {
      const { result, rerender } = await renderHook(useOwnedCalendarZoom, {
        initialProps: props,
      })
      const layout = result.current.onViewportLayout
      const onViewportGeometryChange = jest.fn()
      await rerender({ ...props, onViewportGeometryChange })
      expect(result.current.onViewportLayout).toBe(layout)
      await act(async () => {
        result.current.onViewportLayout({
          nativeEvent: { layout: { x: 0, y: 0, width: 411, height: 640 } },
        } as Parameters<typeof result.current.onViewportLayout>[0])
      })
      expect(onViewportGeometryChange).toHaveBeenCalledTimes(1)
      expect(props.onViewportGeometryChange).not.toHaveBeenCalled()
    })

    it("re-seeks an Android zoom once the taller content commits", async () => {
      await withOs("android", async () => {
        const frames: FrameRequestCallback[] = []
        const raf = jest
          .spyOn(global, "requestAnimationFrame")
          .mockImplementation((callback) => {
            frames.push(callback)
            return frames.length
          })
        try {
          const { result } = await renderHook(useOwnedCalendarZoom, {
            initialProps: props,
          })
          await act(async () => {
            result.current.onViewportLayout({
              nativeEvent: { layout: { x: 0, y: 0, width: 411, height: 640 } },
            } as Parameters<typeof result.current.onViewportLayout>[0])
          })
          await act(async () => result.current.requestZoom("in"))
          const target = result.current.scrollTargetOffset.get()
          expect(result.current.verticalCallbacksBlocked.get()).toBe(true)

          const nextFrame = () => act(async () => frames.shift()?.(0))
          await nextFrame()
          // The seek is issued again against the committed content height.
          expect(result.current.scrollTargetOffset.get()).toBe(target)
          expect(result.current.verticalCallbacksBlocked.get()).toBe(true)
          await nextFrame()
          expect(result.current.verticalCallbacksBlocked.get()).toBe(false)
        } finally {
          raf.mockRestore()
        }
      })
    })

    it("leaves an Android zoom's offset to a drag that starts before its re-seek", async () => {
      await withOs("android", async () => {
        const frames: FrameRequestCallback[] = []
        const raf = jest
          .spyOn(global, "requestAnimationFrame")
          .mockImplementation((callback) => {
            frames.push(callback)
            return frames.length
          })
        try {
          const { result } = await renderHook(useOwnedCalendarZoom, {
            initialProps: props,
          })
          await act(async () => result.current.requestZoom("in"))
          // A finger lands on the timeline: it unblocks native scroll events
          // itself, and the offset is its own.
          await act(async () => {
            result.current.trackNativeTouch("vertical", true)
            result.current.verticalCallbacksBlocked.set(false)
          })
          const target = result.current.scrollTargetOffset.get()
          await act(async () => frames.shift()?.(0))
          expect(frames).toHaveLength(0)
          expect(result.current.scrollTargetOffset.get()).toBe(target)
          expect(result.current.verticalCallbacksBlocked.get()).toBe(false)
        } finally {
          raf.mockRestore()
        }
      })
    })

    it("drops an Android zoom's re-seek once a drag supersedes it", async () => {
      await withOs("android", async () => {
        const frames: FrameRequestCallback[] = []
        const raf = jest
          .spyOn(global, "requestAnimationFrame")
          .mockImplementation((callback) => {
            frames.push(callback)
            return frames.length
          })
        const cancel = jest
          .spyOn(global, "cancelAnimationFrame")
          .mockImplementation((id) => {
            if (id != null) frames[id - 1] = () => undefined
          })
        try {
          const { result } = await renderHook(useOwnedCalendarZoom, {
            initialProps: props,
          })
          await act(async () => result.current.requestZoom("in"))
          await act(async () => result.current.supersedeZoomReseek())
          expect(cancel).toHaveBeenCalledTimes(1)
        } finally {
          cancel.mockRestore()
          raf.mockRestore()
        }
      })
    })

    it("keeps an Android zoom's re-seek when another seek's unblock lands first", async () => {
      await withOs("android", async () => {
        const frames: FrameRequestCallback[] = []
        const raf = jest
          .spyOn(global, "requestAnimationFrame")
          .mockImplementation((callback) => {
            frames.push(callback)
            return frames.length
          })
        try {
          const { result } = await renderHook(useOwnedCalendarZoom, {
            initialProps: props,
          })
          await act(async () => {
            result.current.onViewportLayout({
              nativeEvent: { layout: { x: 0, y: 0, width: 411, height: 640 } },
            } as Parameters<typeof result.current.onViewportLayout>[0])
          })
          await act(async () => result.current.requestZoom("in"))
          // A geometry unblock (no finger, no newer seek) releases callbacks.
          await act(async () =>
            result.current.verticalCallbacksBlocked.set(false),
          )
          await act(async () => frames.shift()?.(0))
          // The zoom's re-seek still runs and keeps its own second frame.
          expect(frames).toHaveLength(1)
          await act(async () => frames.shift()?.(0))
          expect(result.current.verticalCallbacksBlocked.get()).toBe(false)
        } finally {
          raf.mockRestore()
        }
      })
    })
  })
})
