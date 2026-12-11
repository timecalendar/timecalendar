import { act, render } from "@testing-library/react-native"
import { StrictMode, useState } from "react"
import { AppState, View } from "react-native"
import {
  Gesture,
  GestureDetector,
  GestureHandlerRootView,
} from "react-native-gesture-handler"
import { getByGestureTestId } from "react-native-gesture-handler/jest-utils"
import * as Reanimated from "react-native-reanimated"
import { type SharedValue, useSharedValue } from "react-native-reanimated"
import * as Worklets from "react-native-worklets"

import type { PageSpace } from "@/features/calendar/data"
import {
  firePagerPan,
  flushUiThread,
  holdPagerSprings,
  PAGER_PAN_TEST_ID,
  pagerPanHandlers,
} from "@/test-support/owned-calendar/pager-driver"

import { useOwnedCalendarPager } from "./owned-calendar-pager"

const WEEK: PageSpace = { mode: "week", firstWeekday: 1 }
const DAY: PageSpace = { mode: "day", firstWeekday: 1 }
const ANCHOR = 1_000
const PAGE_WIDTH = 300

type Pager = ReturnType<typeof useOwnedCalendarPager>
type HarnessProps = {
  space?: PageSpace
  anchorIndex?: number
  reduceMotion?: boolean
}

describe("useOwnedCalendarPager", () => {
  const onSettled = jest.fn()
  const onCenterChange = jest.fn()
  const trackNativeTouch = jest.fn()
  let pager: Pager
  let scrollLocked: SharedValue<boolean>

  function Harness({
    space = WEEK,
    anchorIndex = ANCHOR,
    reduceMotion = false,
  }: HarnessProps) {
    const locked = useSharedValue(false)
    scrollLocked = locked
    // Stable, like the coordinator's: the pan is built once per input set.
    const [nativeScrollGesture] = useState(() => Gesture.Native())
    pager = useOwnedCalendarPager({
      space,
      anchorIndex,
      pageWidth: PAGE_WIDTH,
      reduceMotion,
      scrollLocked: locked,
      nativeScrollGesture,
      trackNativeTouch,
      onSettled,
      onCenterChange,
    })
    return (
      <GestureDetector gesture={nativeScrollGesture}>
        <View>
          <GestureDetector gesture={pager.panGesture}>
            <View testID="pager" />
          </GestureDetector>
        </View>
      </GestureDetector>
    )
  }

  const element = (props: HarnessProps = {}) => (
    <GestureHandlerRootView>
      <Harness {...props} />
    </GestureHandlerRootView>
  )

  const mount = async (props: HarnessProps = {}) => {
    const view = await render(element(props))
    await flushUiThread()
    return view
  }

  const livePage = () => pager.slotSource.livePage.get()
  const activeGeneration = () => pager.slotSource.activeGeneration.get()

  /** A drag of `pages` (positive = forward) released at `velocity` pages/s. */
  const swipe = async (pages: number, velocity = 0) => {
    const travel = -pages * PAGE_WIDTH
    await act(async () => {
      firePagerPan([
        { translationX: Math.sign(travel) * 12 },
        { translationX: travel / 2 },
        { translationX: travel, velocityX: -velocity * PAGE_WIDTH },
      ])
    })
    await flushUiThread()
  }

  beforeEach(() => {
    jest.clearAllMocks()
  })

  it("opens at rest on its anchor with five slots around it", async () => {
    await mount()

    expect(activeGeneration()).toBe(0)
    expect(livePage()).toBe(ANCHOR)
    expect(pager.settled).toBe(ANCHOR)
    expect(pager.moving).toBe(false)
    expect(pager.isMoving()).toBe(false)
    expect(pager.mountedIndexes).toEqual([998, 999, 1_000, 1_001, 1_002])
    expect(onSettled).not.toHaveBeenCalled()
  })

  it.each([
    ["a forward fling", 0.1, 3, ANCHOR + 1],
    ["a backward fling", -0.1, -3, ANCHOR - 1],
    ["a slow drag past a third of a page", 0.4, 0, ANCHOR + 1],
    ["a slow drag short of a third of a page", 0.3, 0, ANCHOR],
    ["a fling against its drag", 0.6, -3, ANCHOR - 1],
  ] as const)(
    "settles %s on the page it aims at",
    async (_name, pages, velocity, landing) => {
      await mount()

      await swipe(pages, velocity)

      expect(livePage()).toBe(landing)
      expect(pager.settled).toBe(landing)
      expect(onSettled.mock.calls).toEqual([[landing]])
      expect(pager.mountedIndexes[2]).toBe(landing)
      expect(trackNativeTouch.mock.calls).toEqual([
        ["horizontal", true],
        ["horizontal", false],
      ])
    },
  )

  it("follows the finger, clamped to one page either side of its target", async () => {
    await mount()
    const pan = pagerPanHandlers()

    await act(async () => {
      pan.onBegin({})
      pan.onStart({ translationX: -12 })
      pan.onUpdate({ translationX: -12 - 0.25 * PAGE_WIDTH })
    })
    expect(livePage()).toBeCloseTo(ANCHOR + 0.25)

    await act(async () => {
      pan.onUpdate({ translationX: -12 - 3 * PAGE_WIDTH })
    })
    expect(livePage()).toBe(ANCHOR + 1)
    await act(async () => {
      pan.onUpdate({ translationX: -12 + 3 * PAGE_WIDTH })
    })
    expect(livePage()).toBe(ANCHOR - 1)
    expect(onSettled).not.toHaveBeenCalled()
  })

  it("chains rapid swipes from the target in flight, one page each", async () => {
    const springs = holdPagerSprings()
    try {
      const view = await mount()

      await swipe(0.6, 3)
      expect(onCenterChange).toHaveBeenLastCalledWith(ANCHOR + 1)
      expect(pager.isMoving()).toBe(true)
      await swipe(0.6, 3)
      await swipe(0.6, 3)

      expect(springs.targets).toEqual([ANCHOR + 1, ANCHOR + 2, ANCHOR + 3])
      expect(springs.inFlight()).toBe(1)
      expect(onCenterChange.mock.calls).toEqual([
        [ANCHOR + 1],
        [ANCHOR + 2],
        [ANCHOR + 3],
      ])
      expect(onSettled).not.toHaveBeenCalled()
      expect(pager.moving).toBe(true)

      await springs.land()

      expect(onSettled.mock.calls).toEqual([[ANCHOR + 3]])
      expect(pager.settled).toBe(ANCHOR + 3)
      expect(pager.isMoving()).toBe(false)
      // React is still moving until its owner adopts the settled page.
      expect(pager.moving).toBe(true)
      await view.rerender(element({ anchorIndex: ANCHOR + 3 }))
      await flushUiThread()
      expect(pager.moving).toBe(false)
      expect(springs.targets).toHaveLength(3)
    } finally {
      springs.restore()
    }
  })

  it("returns exactly one page when a swipe reverses one in flight", async () => {
    const springs = holdPagerSprings()
    try {
      await mount()

      await swipe(0.6, 3)
      await swipe(0.6, 3)
      await swipe(-0.6, -3)

      expect(springs.targets).toEqual([ANCHOR + 1, ANCHOR + 2, ANCHOR + 1])
      await springs.land()
      expect(onSettled.mock.calls).toEqual([[ANCHOR + 1]])
      expect(pager.settled).toBe(ANCHOR + 1)
    } finally {
      springs.restore()
    }
  })

  it("reverses cleanly when rapid swipes outrun the spring by more than one page", async () => {
    const springs = holdPagerSprings()
    try {
      await mount()
      // Stack 3 rapid left swipes so targetPage is ANCHOR + 3, then simulate
      // the spring only having reached ANCHOR + 1.2 when the user reverses
      // right with a slow drag (below FLING_VELOCITY).
      await swipe(0.6, 3)
      await swipe(0.6, 3)
      await swipe(0.6, 3)
      pager.slotSource.livePage.set(ANCHOR + 1.2)

      const pan = pagerPanHandlers()
      await act(async () => {
        pan.onBegin({})
        pan.onStart({ translationX: 12 })
        pan.onUpdate({ translationX: 12 + 0.5 * PAGE_WIDTH })
      })
      // Must follow the finger backward (1.2 -> 0.7), never jump forward to base - 1 (2.0).
      expect(livePage()).toBeCloseTo(ANCHOR + 0.7)

      await act(async () => {
        pan.onEnd({ translationX: 12 + 0.5 * PAGE_WIDTH, velocityX: 100 }, true)
        pan.onFinalize({}, true)
      })
      await flushUiThread()

      expect(springs.targets).toEqual([
        ANCHOR + 1,
        ANCHOR + 2,
        ANCHOR + 3,
        ANCHOR + 2,
      ])
      await springs.land()
      expect(onSettled.mock.calls).toEqual([[ANCHOR + 2]])
    } finally {
      springs.restore()
    }
  })

  it("holds a moving pager under a finger and releases it to its target on a tap", async () => {
    const springs = holdPagerSprings()
    try {
      await mount()
      await swipe(0.6, 3)
      const pan = pagerPanHandlers()

      await act(async () => pan.onBegin({}))
      expect(springs.inFlight()).toBe(0)
      expect(onSettled).not.toHaveBeenCalled()

      await act(async () => pan.onFinalize({}, false))
      expect(springs.targets).toEqual([ANCHOR + 1, ANCHOR + 1])
      await springs.land()
      expect(onSettled.mock.calls).toEqual([[ANCHOR + 1]])
    } finally {
      springs.restore()
    }
  })

  it("lets a 30° diagonal page (even with coalesced frames) and fails steep drags, taps, and pinches", async () => {
    await mount()
    const pan = getByGestureTestId(PAGER_PAN_TEST_ID) as unknown as {
      config: {
        manualActivation?: boolean
        maxPointers: number
      }
      handlers: {
        onTouchesDown: (
          event: {
            numberOfTouches: number
            allTouches: { absoluteX: number; absoluteY: number }[]
          },
          stateManager: { activate: () => void; fail: () => void },
        ) => void
        onTouchesMove: (
          event: {
            numberOfTouches: number
            allTouches: { absoluteX: number; absoluteY: number }[]
          },
          stateManager: { activate: () => void; fail: () => void },
        ) => void
        onTouchesUp: (
          event: { numberOfTouches: number },
          stateManager: { activate: () => void; fail: () => void },
        ) => void
      }
    }
    expect(pan.config.manualActivation).toBe(true)
    expect(pan.config.maxPointers).toBe(1)

    const decide = (dx: number, dy: number) => {
      const activate = jest.fn()
      const fail = jest.fn()
      const manager = { activate, fail }
      pan.handlers.onTouchesDown(
        {
          numberOfTouches: 1,
          allTouches: [{ absoluteX: 200, absoluteY: 400 }],
        },
        manager,
      )
      pan.handlers.onTouchesMove(
        {
          numberOfTouches: 1,
          allTouches: [{ absoluteX: 200 + dx, absoluteY: 400 + dy }],
        },
        manager,
      )
      return {
        activated: activate.mock.calls.length,
        failed: fail.mock.calls.length,
      }
    }

    // Pure horizontal and 30° diagonals activate — even on a 150px coalesced jump.
    expect(decide(-12, 0)).toEqual({ activated: 1, failed: 0 })
    expect(decide(-12, -12 * Math.tan(Math.PI / 6))).toEqual({
      activated: 1,
      failed: 0,
    })
    expect(decide(-150, -150 * Math.tan(Math.PI / 6))).toEqual({
      activated: 1,
      failed: 0,
    })
    // Sub-slop movement waits for more travel; a tap lifting before slop fails.
    const tapActivate = jest.fn()
    const tapFail = jest.fn()
    pan.handlers.onTouchesDown(
      { numberOfTouches: 1, allTouches: [{ absoluteX: 200, absoluteY: 400 }] },
      { activate: tapActivate, fail: tapFail },
    )
    pan.handlers.onTouchesMove(
      { numberOfTouches: 1, allTouches: [{ absoluteX: 203, absoluteY: 402 }] },
      { activate: tapActivate, fail: tapFail },
    )
    expect(tapActivate).not.toHaveBeenCalled()
    expect(tapFail).not.toHaveBeenCalled()
    pan.handlers.onTouchesUp(
      { numberOfTouches: 0 },
      { activate: tapActivate, fail: tapFail },
    )
    expect(tapFail).toHaveBeenCalledTimes(1)

    // Steep drags (45°, 70°, 90°) fail immediately at 8 pt to vertical scroll.
    expect(decide(-10, -10)).toEqual({ activated: 0, failed: 1 })
    expect(decide(-5, -14)).toEqual({ activated: 0, failed: 1 })
    expect(decide(0, -10)).toEqual({ activated: 0, failed: 1 })

    // A second finger immediately fails the pan so pinch can take over.
    const pinchFail = jest.fn()
    pan.handlers.onTouchesDown(
      {
        numberOfTouches: 2,
        allTouches: [
          { absoluteX: 150, absoluteY: 400 },
          { absoluteX: 250, absoluteY: 400 },
        ],
      },
      { activate: jest.fn(), fail: pinchFail },
    )
    expect(pinchFail).toHaveBeenCalledTimes(1)

    const travel = -0.6 * PAGE_WIDTH
    const diagonal = Math.tan(Math.PI / 6)
    await act(async () => {
      firePagerPan([
        { translationX: -12, translationY: 12 * diagonal },
        {
          translationX: travel,
          translationY: -travel * diagonal,
          velocityX: -3 * PAGE_WIDTH,
        },
      ])
    })
    await flushUiThread()
    expect(onSettled.mock.calls).toEqual([[ANCHOR + 1]])
  })

  it("reports nothing when the vertical scroll wins the touch", async () => {
    await mount()
    const pan = pagerPanHandlers()

    // A pan that fails before activating never reaches onStart or onEnd.
    await act(async () => {
      pan.onBegin({})
      pan.onFinalize({}, false)
    })
    await flushUiThread()

    expect(livePage()).toBe(ANCHOR)
    expect(onCenterChange).not.toHaveBeenCalled()
    expect(onSettled).not.toHaveBeenCalled()
    expect(trackNativeTouch.mock.calls).toEqual([
      ["horizontal", true],
      ["horizontal", false],
    ])
  })

  it("ignores the drag while a pinch locks scrolling and returns to its page", async () => {
    await mount()
    const pan = pagerPanHandlers()

    await act(async () => {
      pan.onBegin({})
      pan.onStart({ translationX: -12 })
      scrollLocked.set(true)
      pan.onUpdate({ translationX: -12 - 0.8 * PAGE_WIDTH })
    })
    expect(livePage()).toBe(ANCHOR)
    await act(async () => {
      pan.onEnd({ translationX: -0.8 * PAGE_WIDTH, velocityX: -900 }, true)
      pan.onFinalize({}, true)
    })
    await flushUiThread()

    expect(onSettled.mock.calls).toEqual([[ANCHOR]])
    expect(onCenterChange).toHaveBeenCalledWith(ANCHOR)
    expect(onCenterChange).not.toHaveBeenCalledWith(ANCHOR + 1)
  })

  it("stacks steps atomically into one animated jump", async () => {
    const springs = holdPagerSprings()
    try {
      await mount()

      await act(async () => {
        pager.step(1, true)
        pager.step(1, true)
      })
      await flushUiThread()

      expect(pager.mountedIndexes[2]).toBe(ANCHOR + 2)
      expect(springs.targets).toEqual([ANCHOR + 2])
      expect(onSettled).not.toHaveBeenCalled()
      await springs.land()
      expect(onSettled.mock.calls).toEqual([[ANCHOR + 2]])
    } finally {
      springs.restore()
    }
  })

  it("jumps to the page without a spring when motion is reduced", async () => {
    const spring = jest.spyOn(Reanimated, "withSpring")
    try {
      await mount({ reduceMotion: true })

      await act(async () => pager.step(-1, false))
      await flushUiThread()

      expect(spring).not.toHaveBeenCalled()
      expect(livePage()).toBe(ANCHOR - 1)
      expect(onSettled.mock.calls).toEqual([[ANCHOR - 1]])
    } finally {
      spring.mockRestore()
    }
  })

  it("springs to an anchor it did not report (Today) from its neighbour", async () => {
    // The pager's worklets are built once, on mount: spy before it.
    const springs = recordSprings()
    try {
      const view = await mount()
      await view.rerender(element({ anchorIndex: ANCHOR + 40 }))
      await flushUiThread()

      expect(pager.mountedIndexes[2]).toBe(ANCHOR + 40)
      // Only the target's window is mounted: the spring starts on its neighbour.
      expect(springs.runs).toEqual([{ from: ANCHOR + 39, to: ANCHOR + 40 }])
      expect(onSettled.mock.calls).toEqual([[ANCHOR + 40]])
      expect(pager.settled).toBe(ANCHOR + 40)

      // The anchor the pager just reported is not jumped to again.
      await view.rerender(element({ anchorIndex: ANCHOR + 40 }))
      await flushUiThread()
      expect(springs.runs).toHaveLength(1)
    } finally {
      springs.restore()
    }
  })

  it("retires a pan in flight when an external anchor (Today) jumps under it", async () => {
    const view = await mount({ reduceMotion: true })
    const pan = pagerPanHandlers()
    await act(async () => {
      pan.onBegin({})
      pan.onStart({ translationX: 0 })
      pan.onUpdate({ translationX: -0.4 * PAGE_WIDTH })
    })
    expect(livePage()).toBeCloseTo(ANCHOR + 0.4)

    await view.rerender(
      element({ anchorIndex: ANCHOR + 40, reduceMotion: true }),
    )
    await flushUiThread()
    expect(livePage()).toBe(ANCHOR + 40)
    expect(trackNativeTouch).toHaveBeenLastCalledWith("horizontal", false)
    expect(pager.moving).toBe(false)

    // The retired finger's moves and release page nothing.
    await act(async () => {
      pan.onUpdate({ translationX: -0.8 * PAGE_WIDTH })
    })
    expect(livePage()).toBe(ANCHOR + 40)
    await act(async () => {
      pan.onEnd({ translationX: -0.9 * PAGE_WIDTH, velocityX: -2_000 }, true)
      pan.onFinalize({}, true)
    })
    await flushUiThread()

    expect(livePage()).toBe(ANCHOR + 40)
    expect(pager.settled).toBe(ANCHOR + 40)
    expect(pager.isMoving()).toBe(false)
    expect(pager.mountedIndexes[2]).toBe(ANCHOR + 40)
    expect(onSettled.mock.calls).toEqual([[ANCHOR + 40]])
  })

  it("jumps straight to Today when motion is reduced", async () => {
    const view = await mount({ reduceMotion: true })
    const spring = jest.spyOn(Reanimated, "withSpring")
    try {
      await view.rerender(
        element({ anchorIndex: ANCHOR - 12, reduceMotion: true }),
      )
      await flushUiThread()

      expect(spring).not.toHaveBeenCalled()
      expect(livePage()).toBe(ANCHOR - 12)
      expect(onSettled.mock.calls).toEqual([[ANCHOR - 12]])
    } finally {
      spring.mockRestore()
    }
  })

  it("adopts a new space at rest on its origin and drops the old space's settle", async () => {
    const springs = holdPagerSprings()
    try {
      const view = await mount()
      await swipe(0.6, 3)
      expect(springs.inFlight()).toBe(1)
      const weekSpaceKey = pager.spaceKey

      const ui = holdUiThread()
      try {
        await view.rerender(element({ space: DAY, anchorIndex: 7_000 }))
        // Until the UI thread adopts it, the new space's slots rest on its origin.
        expect(pager.spaceKey).not.toBe(weekSpaceKey)
        expect(pager.slotSource).toMatchObject({ generation: 1, origin: 7_000 })
        expect(activeGeneration()).toBe(0)
        expect(pager.mountedIndexes).toEqual([
          6_998, 6_999, 7_000, 7_001, 7_002,
        ])

        await ui.flush()
      } finally {
        ui.restore()
      }
      expect(activeGeneration()).toBe(1)
      expect(livePage()).toBe(7_000)

      // The Week spring was cancelled by the adoption; a late completion of
      // it reports nothing for the Day space.
      await springs.land()
      expect(onSettled).not.toHaveBeenCalled()
      expect(pager.settled).toBe(7_000)

      await swipe(0.6, 3)
      await springs.land()
      expect(onSettled.mock.calls).toEqual([[7_001]])
    } finally {
      springs.restore()
    }
  })

  it("adopts only the latest space after Week → Day → Week within one frame", async () => {
    const view = await mount()
    const ui = holdUiThread()
    try {
      await view.rerender(element({ space: DAY, anchorIndex: 7_000 }))
      await view.rerender(element({ space: WEEK, anchorIndex: ANCHOR }))
      await ui.flush()
    } finally {
      ui.restore()
    }

    expect(pager.slotSource).toMatchObject({ generation: 2, origin: ANCHOR })
    expect(activeGeneration()).toBe(2)
    expect(livePage()).toBe(ANCHOR)
    expect(onSettled).not.toHaveBeenCalled()

    await swipe(-0.6, -3)
    expect(onSettled.mock.calls).toEqual([[ANCHOR - 1]])
  })

  it("drops a Week settle that lands after React opened the Day space", async () => {
    const springs = holdPagerSprings()
    try {
      const view = await mount()
      await swipe(0.6, 3)
      expect(springs.inFlight()).toBe(1)
      onCenterChange.mockClear()

      const ui = holdUiThread()
      try {
        await view.rerender(element({ space: DAY, anchorIndex: 7_000 }))
        // The UI thread has not adopted Day yet: the Week spring lands in its
        // own (still active) generation and reports a Week page.
        await springs.land()
        expect(onSettled).not.toHaveBeenCalled()
        expect(onCenterChange).not.toHaveBeenCalled()
        await ui.flush()
      } finally {
        ui.restore()
      }
      expect(pager.settled).toBe(7_000)

      // The Day anchor was not overwritten by the Week page: re-rendering it
      // is no jump, and the next swipe pages from the Day origin.
      await view.rerender(element({ space: DAY, anchorIndex: 7_000 }))
      await flushUiThread()
      expect(springs.inFlight()).toBe(0)
      await swipe(0.6, 3)
      await springs.land()
      expect(onSettled.mock.calls).toEqual([[7_001]])
    } finally {
      springs.restore()
    }
  })

  it("reports a dragging finger as motion before any target moves", async () => {
    await mount()
    const pan = pagerPanHandlers()

    await act(async () => pan.onBegin({}))
    expect(pager.moving).toBe(false)
    await act(async () => {
      pan.onStart({ translationX: 0 })
      pan.onUpdate({ translationX: -0.1 * PAGE_WIDTH })
    })
    expect(pager.moving).toBe(true)

    await act(async () => {
      pan.onEnd({ translationX: -0.1 * PAGE_WIDTH, velocityX: 0 }, true)
      pan.onFinalize({}, true)
    })
    await flushUiThread()
    expect(pager.moving).toBe(false)
    expect(pager.settled).toBe(ANCHOR)
  })

  it("keeps reporting settles after a StrictMode effect replay", async () => {
    await render(<StrictMode>{element()}</StrictMode>)
    await flushUiThread()

    await swipe(0.6, 3)

    expect(onSettled.mock.calls).toEqual([[ANCHOR + 1]])
    expect(pager.settled).toBe(ANCHOR + 1)
  })

  it("revives a pager that Fast Refresh retired after re-adopting it", async () => {
    const queued: { name: string; run: () => void }[] = []
    const spy = jest
      .spyOn(Worklets, "scheduleOnUI")
      .mockImplementation((worklet, ...args) => {
        queued.push({
          name: (worklet as { name: string }).name,
          run: () => (worklet as (...params: unknown[]) => void)(...args),
        })
      })
    try {
      await render(<StrictMode>{element()}</StrictMode>)
      // Fast Refresh replays the layout effects (the adoption) before the
      // passive cleanup retires the pager, then the passive setup runs.
      // StrictMode mounts (adopt, revive), retires, then mounts again.
      expect(queued).toHaveLength(5)
      const names = queued.map(({ name }) => name)
      const last = (name: string) => queued[names.lastIndexOf(name)]!
      const adopt = last(names[0]!)
      const revive = last(names[1]!)
      const retire = last(names[2]!)
      for (const step of [adopt, retire]) step.run()
      expect(activeGeneration()).toBe(-1)
      revive.run()
    } finally {
      spy.mockRestore()
    }
    await flushUiThread()
    expect(activeGeneration()).toBe(0)
    expect(livePage()).toBe(ANCHOR)

    await swipe(0.6, 3)
    expect(onSettled.mock.calls).toEqual([[ANCHOR + 1]])
  })

  it("forgets a touch in flight when the space switches under it", async () => {
    const view = await mount()
    await act(async () => pagerPanHandlers().onBegin({}))
    expect(trackNativeTouch).toHaveBeenLastCalledWith("horizontal", true)

    await view.rerender(element({ space: DAY, anchorIndex: 7_000 }))
    await flushUiThread()

    expect(trackNativeTouch).toHaveBeenLastCalledWith("horizontal", false)
  })

  it("never deadlocks `moving` when Week ↔ Day retires a touch before it activates", async () => {
    const view = await mount()
    const pan = pagerPanHandlers()
    await act(async () => pan.onBegin({}))

    await view.rerender(element({ space: DAY, anchorIndex: 7_000 }))
    await flushUiThread()

    // The retired touch's late activation and release claim nothing.
    await act(async () => {
      pan.onStart({ translationX: 0 })
      pan.onUpdate({ translationX: -0.5 * PAGE_WIDTH })
      pan.onEnd({ translationX: -0.5 * PAGE_WIDTH, velocityX: 0 }, true)
      pan.onFinalize({}, true)
    })
    await flushUiThread()

    expect(pager.isMoving()).toBe(false)
    expect(pager.moving).toBe(false)
    expect(livePage()).toBe(7_000)
    expect(onSettled).not.toHaveBeenCalled()
    // The new space pages normally afterwards.
    await swipe(0.6, 3)
    expect(onSettled.mock.calls).toEqual([[7_001]])
  })

  it("fails a retired touch's direction decision instead of activating it", async () => {
    const view = await mount()
    const pan = getByGestureTestId(PAGER_PAN_TEST_ID) as unknown as {
      handlers: {
        onBegin: (event: Record<string, unknown>) => void
        onTouchesDown: (event: unknown, manager: unknown) => void
        onTouchesMove: (event: unknown, manager: unknown) => void
      }
    }
    const manager = { activate: jest.fn(), fail: jest.fn() }
    const touches = (x: number) => ({
      numberOfTouches: 1,
      allTouches: [{ absoluteX: x, absoluteY: 0 }],
    })
    await act(async () => {
      pan.handlers.onTouchesDown(touches(100), manager)
      pan.handlers.onBegin({})
    })
    await view.rerender(element({ space: DAY, anchorIndex: 7_000 }))
    await flushUiThread()

    await act(async () => pan.handlers.onTouchesMove(touches(40), manager))

    expect(manager.activate).not.toHaveBeenCalled()
    expect(manager.fail).toHaveBeenCalledTimes(1)
  })

  it("lands a pan in flight on its target when the app leaves the foreground", async () => {
    const view = await mount()
    const onAppState = jest
      .mocked(AppState.addEventListener)
      .mock.calls.findLast(([type]) => type === "change")?.[1] as
      | ((state: string) => void)
      | undefined
    const pan = pagerPanHandlers()
    await act(async () => {
      pan.onBegin({})
      pan.onStart({ translationX: 0 })
      pan.onUpdate({ translationX: -0.4 * PAGE_WIDTH })
    })
    expect(pager.isMoving()).toBe(true)
    expect(livePage()).toBeCloseTo(ANCHOR + 0.4)

    await act(async () => onAppState?.("background"))
    await flushUiThread()

    expect(livePage()).toBe(ANCHOR)
    expect(pager.isMoving()).toBe(false)
    expect(pager.moving).toBe(false)
    expect(trackNativeTouch).toHaveBeenLastCalledWith("horizontal", false)
    // The swallowed release, delivered on resume, pages nothing.
    await act(async () => {
      pan.onEnd({ translationX: -0.9 * PAGE_WIDTH, velocityX: -2_000 }, true)
      pan.onFinalize({}, true)
    })
    await flushUiThread()
    expect(livePage()).toBe(ANCHOR)
    expect(pager.settled).toBe(ANCHOR)
    void view
  })

  it("lets a released swipe's spring land by itself when the app leaves the foreground", async () => {
    const springs = holdPagerSprings()
    try {
      await mount()
      await swipe(0.6, 3)
      expect(springs.inFlight()).toBe(1)
      for (const [type, listener] of jest.mocked(AppState.addEventListener).mock
        .calls)
        if (type === "change") (listener as (state: string) => void)("inactive")
      await flushUiThread()

      expect(springs.inFlight()).toBe(1)
      expect(onSettled).not.toHaveBeenCalled()
      await springs.land()
      expect(onSettled.mock.calls).toEqual([[ANCHOR + 1]])
    } finally {
      springs.restore()
    }
  })

  it("reads the page width on the UI thread without re-creating the pan", async () => {
    const view = await mount()
    const gesture = pager.panGesture
    expect(pager.slotSource.pageWidthShared?.get()).toBe(PAGE_WIDTH)

    // A re-render with the same inputs (a target commit) keeps the gesture.
    await view.rerender(element())
    expect(pager.panGesture).toBe(gesture)
  })

  /** Queues `scheduleOnUI` callbacks so pre-adoption state is asserted deterministically. */
  function holdUiThread() {
    const queued: (() => void)[] = []
    const spy = jest
      .spyOn(Worklets, "scheduleOnUI")
      .mockImplementation((worklet, ...args) => {
        queued.push(() => {
          ;(worklet as (...params: unknown[]) => void)(...args)
        })
      })
    return {
      flush: async () => {
        const pending = queued.splice(0)
        for (const run of pending) run()
        await flushUiThread()
      },
      restore: () => spy.mockRestore(),
    }
  }

  /** Records where each spring starts and lands it at once, like the mock. */
  function recordSprings() {
    const runs: { from: number; to: number }[] = []
    const spy = jest
      .spyOn(Reanimated, "withSpring")
      .mockImplementation((toValue, _config, callback) => {
        runs.push({ from: livePage(), to: toValue as number })
        callback?.(true)
        return toValue
      })
    return { runs, restore: () => spy.mockRestore() }
  }
})
