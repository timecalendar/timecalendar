import { act, fireEvent, screen } from "@testing-library/react-native"
import { State } from "react-native-gesture-handler"
import {
  fireGestureHandler,
  getByGestureTestId,
} from "react-native-gesture-handler/jest-utils"
import * as Reanimated from "react-native-reanimated"

import { pagerPageWidth } from "@/features/calendar/renderer/owned-calendar-pager-slot"

export const PAGER_PAN_TEST_ID = "owned-calendar-pager-pan"

/** Lets the UI-thread work scheduled by the pager (`scheduleOnUI`) run. */
export async function flushUiThread(): Promise<void> {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
}

/** One pan event: horizontal travel and release velocity in px / px·s⁻¹. */
export type PanSample = {
  translationX: number
  translationY?: number
  velocityX?: number
}

type SpringCallback = (finished?: boolean) => void

/**
 * Holds the pager's springs in flight. The Reanimated Jest mock lands a spring
 * the moment it starts; here a spring still takes its target value at once
 * (the slots read it) but its completion waits for `land()`, and a
 * `cancelAnimation` interrupts every spring in flight, like the UI thread.
 */
export function holdPagerSprings() {
  let inFlight: SpringCallback[] = []
  const targets: number[] = []
  const spring = jest
    .spyOn(Reanimated, "withSpring")
    .mockImplementation((toValue, _config, callback) => {
      targets.push(toValue as number)
      if (callback !== undefined) inFlight.push(callback as SpringCallback)
      return toValue
    })
  const cancel = jest
    .spyOn(Reanimated, "cancelAnimation")
    .mockImplementation(() => {
      const interrupted = inFlight
      inFlight = []
      for (const callback of interrupted) callback(false)
    })
  return {
    /** Every spring target, in start order. */
    targets,
    inFlight: () => inFlight.length,
    /** Lands every spring in flight and lets the settles reach React. */
    land: async () => {
      const landing = inFlight
      inFlight = []
      for (const callback of landing) callback(true)
      await flushUiThread()
    },
    restore: () => {
      spring.mockRestore()
      cancel.mockRestore()
    },
  }
}

type PanHandlerEvent = Record<string, unknown>

/**
 * The pager pan's worklet handlers, for a finger held between its phases
 * (`fireGestureHandler` always plays a gesture through to its end).
 */
export function pagerPanHandlers() {
  return (
    getByGestureTestId(PAGER_PAN_TEST_ID) as unknown as {
      handlers: {
        onBegin: (event: PanHandlerEvent) => void
        onStart: (event: PanHandlerEvent) => void
        onUpdate: (event: PanHandlerEvent) => void
        onEnd: (event: PanHandlerEvent, success: boolean) => void
        onFinalize: (event: PanHandlerEvent, success: boolean) => void
      }
    }
  ).handlers
}

/**
 * Plays one finger through the pager's `Gesture.Pan`: it begins, activates on
 * the first sample, moves through the others and lifts with the last one's
 * velocity. A touch that never activates (a tap, or a drag the vertical scroll
 * wins) is `pagerPanHandlers().onBegin` then `onFinalize`: the Jest utility
 * always ends a gesture with END, which would also run `onEnd`.
 */
export function firePagerPan(samples: readonly PanSample[]): void {
  const event = ({
    translationX,
    translationY = 0,
    velocityX = 0,
  }: PanSample) => ({
    translationX,
    translationY,
    velocityX,
    velocityY: 0,
    numberOfPointers: 1,
  })
  const last = samples[samples.length - 1] ?? { translationX: 0 }
  fireGestureHandler(getByGestureTestId(PAGER_PAN_TEST_ID), [
    { state: State.BEGAN, ...event({ translationX: 0 }) },
    ...samples.map((sample) => ({ state: State.ACTIVE, ...event(sample) })),
    { state: State.END, ...event(last) },
  ])
}

/**
 * Drives the owned Calendar's horizontal pager the way the device does: a
 * viewport layout that sizes the pages, then finger pans on the UI-thread
 * pager gesture. Positions are in pages from the page the pager opened on, so
 * a driver reads like the swipes it plays.
 */
export async function placeCalendarPager({
  width = 400,
  height = 800,
}: { width?: number; height?: number } = {}) {
  await act(async () => {
    fireEvent(screen.getByTestId("owned-calendar-canvas"), "layout", {
      nativeEvent: { layout: { x: 0, y: 0, width, height } },
    })
  })
  await flushUiThread()
  const pageWidth = pagerPageWidth(width)

  /** A drag of `pages` (positive pages forward, i.e. the finger moves left) lifting at `velocity` pages/s. */
  const pan = (pages: number, velocity = 0) => {
    const travel = -pages * pageWidth
    firePagerPan([
      { translationX: Math.sign(travel) * 12 },
      { translationX: travel / 2 },
      { translationX: travel, velocityX: -velocity * pageWidth },
    ])
  }

  /** One full swipe in `direction` that commits a page and comes to rest. */
  const swipeOnce = async (direction: -1 | 1) => {
    await act(async () => {
      pan(direction * 0.6, direction * 2)
    })
    await flushUiThread()
  }

  /** Swipes one page at a time from `from` to `to` pages, each coming to rest. */
  const swipe = async (from: number, to: number) => {
    const direction = Math.sign(to - from) as -1 | 1
    for (let step = 0; step < Math.abs(to - from); step += 1) {
      await swipeOnce(direction)
    }
  }

  return { pageWidth, pan, swipe, swipeOnce }
}
