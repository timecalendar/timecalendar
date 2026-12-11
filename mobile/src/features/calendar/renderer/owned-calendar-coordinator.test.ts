import { act, renderHook } from "@testing-library/react-native"
import { AppState } from "react-native"
import { PointerType, State } from "react-native-gesture-handler"
import * as Reanimated from "react-native-reanimated"
import type * as Worklets from "react-native-worklets"

import {
  type OwnedCalendarCoordinatorProps,
  useOwnedCalendarCoordinator,
} from "./owned-calendar-coordinator"

const props: OwnedCalendarCoordinatorProps = {
  anchor: new Date("2026-06-15T00:00:00.000Z"),
  mode: "week",
  displayZone: "UTC",
  currentDate: new Date("2026-06-17T12:00:00.000Z"),
  initialVerticalOffset: 0,
  initialPixelsPerHour: 60,
  onVerticalOffsetSettled: jest.fn(),
  onZoomSettled: jest.fn(),
}

const CANVAS_CALLBACKS = [
  "onViewportGeometryChange",
  "onViewportLayout",
  "settleVertical",
  "onScrollEndDrag",
  "onScrollBeginDrag",
  "onMomentumScrollBegin",
] as const

describe("useOwnedCalendarCoordinator", () => {
  it("keeps every canvas callback's identity across re-renders, calling the latest handlers", async () => {
    const { result, rerender } = await renderHook(useOwnedCalendarCoordinator, {
      initialProps: props,
    })
    const first = Object.fromEntries(
      CANVAS_CALLBACKS.map((name) => [name, result.current[name]]),
    )

    // A page settle, a header update, a clock tick and a resize all
    // re-render the owner; the memoized canvas must see none of them.
    const onVerticalOffsetSettled = jest.fn()
    await rerender({
      ...props,
      currentDate: new Date("2026-06-17T12:01:00.000Z"),
      onVerticalOffsetSettled,
    })
    await act(async () =>
      result.current.onViewportGeometryChange({
        width: 400,
        height: 800,
        topInset: 0,
        bottomInset: 0,
      }),
    )
    for (const name of CANVAS_CALLBACKS)
      expect(result.current[name]).toBe(first[name])

    // The stable entry points still reach the latest render's handlers.
    await act(async () =>
      result.current.settleVertical({
        nativeEvent: { contentOffset: { x: 0, y: 120 } },
      } as Parameters<typeof result.current.settleVertical>[0]),
    )
    expect(onVerticalOffsetSettled).toHaveBeenCalledWith(120)
    expect(props.onVerticalOffsetSettled).not.toHaveBeenCalled()
  })

  describe("races between the pinch and the JS thread", () => {
    const scrollTo = jest.fn()
    // `scheduleOnRN` callbacks queued on the UI thread, run when flushed.
    let queued: (() => void)[] = []
    const flush = async () =>
      act(async () => {
        const pending = queued
        queued = []
        for (const run of pending) run()
      })
    const pinchEvent = (scale = 1) => ({
      handlerTag: 1,
      state: State.ACTIVE,
      oldState: State.BEGAN,
      pointerType: PointerType.TOUCH,
      numberOfPointers: 2,
      focalX: 160,
      focalY: 400,
      scale,
      velocity: 0,
    })
    const scrollEvent = (y: number) =>
      ({ nativeEvent: { contentOffset: { x: 0, y } } }) as Parameters<
        ReturnType<typeof useOwnedCalendarCoordinator>["settleVertical"]
      >[0]
    const geometry = { width: 400, height: 800, topInset: 0, bottomInset: 0 }

    beforeEach(() => {
      jest.clearAllMocks()
      queued = []
      jest.spyOn(Reanimated, "useAnimatedRef").mockReturnValue({
        current: { scrollTo },
      } as unknown as ReturnType<typeof Reanimated.useAnimatedRef>)
    })
    afterEach(() => jest.restoreAllMocks())

    // The pinch worklets capture `scheduleOnRN` when the gesture is built, so
    // the mocked module's export is replaced before every render: it runs
    // callbacks at once until a test defers them.
    let deferring = false
    const deferScheduleOnRN = () => {
      deferring = true
    }
    beforeEach(() => {
      deferring = false
      jest
        // The mocked module itself: a namespace import is an interop copy.
        .spyOn(
          jest.requireMock<typeof Worklets>("react-native-worklets"),
          "scheduleOnRN",
        )
        .mockImplementation(((fn: (...args: unknown[]) => void, ...args) => {
          if (deferring) queued.push(() => fn(...args))
          else fn(...args)
        }) as typeof Worklets.scheduleOnRN)
    })

    const renderMeasured = async (
      overrides: Partial<OwnedCalendarCoordinatorProps> = {},
    ) => {
      const rendered = await renderHook(useOwnedCalendarCoordinator, {
        initialProps: { ...props, ...overrides },
      })
      await act(async () =>
        rendered.result.current.onViewportGeometryChange(geometry),
      )
      return rendered
    }
    const pinchHandlers = (result: {
      current: ReturnType<typeof useOwnedCalendarCoordinator>
    }) => result.current.pinchGesture.handlers
    const appStateListener = () =>
      jest
        .mocked(AppState.addEventListener)
        .mock.calls.filter(([type]) => type === "change")
        .map(([, listener]) => listener as (state: string) => void)
        .at(-1)!

    it.each(["resize", "foreground exit"] as const)(
      "ignores a pinch start that reaches React after a %s ended the pinch",
      async (ending) => {
        const { result } = await renderMeasured()
        deferScheduleOnRN()
        const handlers = pinchHandlers(result)
        await act(async () => {
          handlers.onBegin?.(pinchEvent())
          handlers.onStart?.(pinchEvent())
          handlers.onUpdate?.(pinchEvent(1.5))
        })
        await act(async () => {
          if (ending === "resize")
            result.current.onViewportGeometryChange({
              ...geometry,
              width: 800,
              height: 400,
            })
          else appStateListener()("background")
        })
        // The pinch's queued start arrives last; its finalize sees no pinch.
        await flush()
        await act(async () => handlers.onFinalize?.(pinchEvent(1.5), false))
        await flush()

        expect(result.current.isVerticalMovementOwned()).toBe(false)
      },
    )

    it("lets a resize abandon a pinch that began during an iOS drag", async () => {
      const onVerticalOffsetSettled = jest.fn()
      const { result } = await renderMeasured({ onVerticalOffsetSettled })
      const handlers = pinchHandlers(result)
      await act(async () => {
        result.current.onScrollBeginDrag()
        handlers.onBegin?.(pinchEvent())
        handlers.onStart?.(pinchEvent())
        handlers.onUpdate?.(pinchEvent(1.5))
      })
      expect(result.current.pixelsPerHour.get()).toBe(90)

      // The automatic insets arrive mid-drag, while the pinch is held.
      await act(async () =>
        result.current.onViewportGeometryChange({
          ...geometry,
          bottomInset: 34,
          rawOffset: 500,
        }),
      )

      expect(result.current.pixelsPerHour.get()).toBe(60)
      expect(result.current.isVerticalMovementOwned()).toBe(false)
      // Native scroll events belong to the vertical owner again.
      await act(async () => result.current.settleVertical(scrollEvent(240)))
      expect(onVerticalOffsetSettled).toHaveBeenLastCalledWith(240)
    })

    it("releases a drag's claim when a zoom command cancels its pending end", async () => {
      const { result } = await renderMeasured()
      await act(async () => {
        result.current.onScrollBeginDrag()
        result.current.onScrollEndDrag(scrollEvent(200))
      })
      expect(result.current.isVerticalMovementOwned()).toBe(true)

      await act(async () => result.current.requestZoom("in"))

      expect(result.current.isVerticalMovementOwned()).toBe(false)
    })

    it("keeps a settled pinch's offset when the app leaves before React hears of it", async () => {
      const onZoomSettled = jest.fn()
      const { result } = await renderMeasured({ onZoomSettled })
      deferScheduleOnRN()
      const handlers = pinchHandlers(result)
      await act(async () => {
        handlers.onBegin?.(pinchEvent())
        handlers.onStart?.(pinchEvent())
        handlers.onUpdate?.(pinchEvent(1.5))
        handlers.onEnd?.(pinchEvent(1.5), true)
        handlers.onFinalize?.(pinchEvent(1.5), true)
      })
      scrollTo.mockClear()

      await act(async () => appStateListener()("background"))
      await flush()

      // No rewind to the pre-pinch offset: the settlement commits the
      // offset native already shows.
      expect(scrollTo).not.toHaveBeenCalled()
      expect(onZoomSettled).toHaveBeenCalledWith(
        expect.objectContaining({ pixelsPerHour: 90, source: "pinch" }),
      )
      expect(result.current.pixelsPerHour.get()).toBe(90)
    })

    it("still rewinds an unsettled pinch when the app leaves", async () => {
      const { result } = await renderMeasured()
      await act(async () => result.current.settleVertical(scrollEvent(300)))
      const handlers = pinchHandlers(result)
      await act(async () => {
        handlers.onBegin?.(pinchEvent())
        handlers.onStart?.(pinchEvent())
        handlers.onUpdate?.(pinchEvent(1.5))
      })
      scrollTo.mockClear()

      await act(async () => appStateListener()("background"))

      expect(result.current.pixelsPerHour.get()).toBe(60)
      expect(scrollTo).toHaveBeenLastCalledWith({ y: 300, animated: false })
    })

    it("commits a pinch that settled on the UI thread when a resize reaches JS before its settlement", async () => {
      const onZoomSettled = jest.fn()
      const { result } = await renderMeasured({ onZoomSettled })
      deferScheduleOnRN()
      const handlers = pinchHandlers(result)
      await act(async () => {
        handlers.onBegin?.(pinchEvent())
        handlers.onStart?.(pinchEvent())
        handlers.onUpdate?.(pinchEvent(1.5))
        handlers.onEnd?.(pinchEvent(1.5), true)
        handlers.onFinalize?.(pinchEvent(1.5), true)
      })

      // A rotation reaches JS while the settlement is still queued.
      await act(async () =>
        result.current.onViewportGeometryChange({
          ...geometry,
          width: 800,
          height: 400,
        }),
      )

      // The surviving scale and the re-anchored offset reach React at once.
      expect(result.current.pixelsPerHour.get()).toBe(90)
      expect(onZoomSettled).toHaveBeenCalledTimes(1)
      const [settlement] = onZoomSettled.mock.calls[0]!
      expect(settlement).toMatchObject({ pixelsPerHour: 90, source: "pinch" })

      // The stale queued settlement (the previous frame's offset) is ignored.
      await flush()
      expect(onZoomSettled).toHaveBeenCalledTimes(1)

      // The committed offset is the re-anchored one the settlement carried.
      scrollTo.mockClear()
      await act(async () => appStateListener()("background"))
      expect(scrollTo).toHaveBeenLastCalledWith({
        y: settlement.rawOffset,
        animated: false,
      })
      expect(result.current.pixelsPerHour.get()).toBe(90)
    })

    it("keeps an unacknowledged pinch's offset when a newer pinch is held as the app leaves", async () => {
      const onZoomSettled = jest.fn()
      const { result } = await renderMeasured({ onZoomSettled })
      deferScheduleOnRN()
      const handlers = pinchHandlers(result)
      await act(async () => {
        handlers.onBegin?.(pinchEvent())
        handlers.onStart?.(pinchEvent())
        handlers.onUpdate?.(pinchEvent(1.5))
        handlers.onEnd?.(pinchEvent(1.5), true)
        handlers.onFinalize?.(pinchEvent(1.5), true)
        // A second pinch starts before the first settlement drains.
        handlers.onBegin?.(pinchEvent())
        handlers.onStart?.(pinchEvent())
        handlers.onUpdate?.(pinchEvent(1.2))
      })
      scrollTo.mockClear()

      await act(async () => appStateListener()("background"))

      // The second pinch rolls back to the first one's settle; the native
      // ScrollView is not rewound to the offset before the first pinch.
      expect(scrollTo).not.toHaveBeenCalled()
      expect(result.current.pixelsPerHour.get()).toBe(90)

      await flush()
      expect(onZoomSettled).toHaveBeenCalledTimes(1)
      expect(onZoomSettled).toHaveBeenCalledWith(
        expect.objectContaining({ pixelsPerHour: 90, source: "pinch" }),
      )
    })

    it.each(["before", "after"] as const)(
      "drops a pending drag end a quick pinch interrupted (rAF %s the pinch start reaches JS)",
      async (frame) => {
        const frames: FrameRequestCallback[] = []
        jest
          .spyOn(globalThis, "requestAnimationFrame")
          .mockImplementation((callback) => frames.push(callback))
        jest
          .spyOn(globalThis, "cancelAnimationFrame")
          .mockImplementation(() => {})
        const onVerticalOffsetSettled = jest.fn()
        const { result } = await renderMeasured({ onVerticalOffsetSettled })
        frames.length = 0
        await act(async () => {
          result.current.onScrollBeginDrag()
          result.current.onScrollEndDrag(scrollEvent(200))
        })
        expect(frames).toHaveLength(1)

        // A pinch starts and ends on the UI thread before JS hears of it.
        deferScheduleOnRN()
        const handlers = pinchHandlers(result)
        await act(async () => {
          handlers.onBegin?.(pinchEvent())
          handlers.onStart?.(pinchEvent())
          handlers.onUpdate?.(pinchEvent(1.5))
          handlers.onFinalize?.(pinchEvent(1.5), false)
        })
        const runFrames = async () =>
          act(async () => {
            for (const callback of frames.splice(0)) callback(0)
          })
        if (frame === "before") {
          await runFrames()
          await flush()
        } else {
          await flush()
          await runFrames()
        }

        expect(onVerticalOffsetSettled).not.toHaveBeenCalledWith(200)
        expect(result.current.isVerticalMovementOwned()).toBe(false)
      },
    )

    it("re-reports away from now when the app leaves a pinch Today interrupted", async () => {
      const onTimelineAwayFromNowChange = jest.fn()
      const { result } = await renderMeasured({ onTimelineAwayFromNowChange })
      await act(async () => result.current.settleVertical(scrollEvent(0)))
      expect(onTimelineAwayFromNowChange).toHaveBeenLastCalledWith(true)
      const calls = onTimelineAwayFromNowChange.mock.calls.length

      const handlers = pinchHandlers(result)
      await act(async () => {
        handlers.onBegin?.(pinchEvent())
        handlers.onStart?.(pinchEvent())
        handlers.onUpdate?.(pinchEvent(1.5))
      })
      await act(async () => result.current.scrollToNow())
      // The finalize that would re-report never runs.
      await act(async () => appStateListener()("background"))

      expect(onTimelineAwayFromNowChange).toHaveBeenCalledTimes(calls + 1)
      expect(onTimelineAwayFromNowChange).toHaveBeenLastCalledWith(true)
    })

    it("re-reports away from now when a pinch Today interrupted is cancelled", async () => {
      const onTimelineAwayFromNowChange = jest.fn()
      const { result } = await renderMeasured({ onTimelineAwayFromNowChange })
      await act(async () => result.current.settleVertical(scrollEvent(0)))
      expect(onTimelineAwayFromNowChange).toHaveBeenLastCalledWith(true)
      const calls = onTimelineAwayFromNowChange.mock.calls.length

      const handlers = pinchHandlers(result)
      await act(async () => {
        handlers.onBegin?.(pinchEvent())
        handlers.onStart?.(pinchEvent())
        handlers.onUpdate?.(pinchEvent(1.5))
      })
      // Today mid-pinch: the caller hid Today; the pinch owns the offset.
      await act(async () => result.current.scrollToNow())
      await act(async () => handlers.onFinalize?.(pinchEvent(1.5), false))

      expect(onTimelineAwayFromNowChange).toHaveBeenCalledTimes(calls + 1)
      expect(onTimelineAwayFromNowChange).toHaveBeenLastCalledWith(true)
    })
  })
})
