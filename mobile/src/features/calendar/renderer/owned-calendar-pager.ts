import { useEffect, useLayoutEffect, useRef, useState } from "react"
import type { GestureType } from "react-native-gesture-handler"
import {
  cancelAnimation,
  type SharedValue,
  useSharedValue,
  withSpring,
} from "react-native-reanimated"
import { scheduleOnRN, scheduleOnUI } from "react-native-worklets"

import {
  MOUNTED_PAGE_RADIUS,
  type PageIndex,
  type PageSpace,
} from "@/features/calendar/data"

import { usePagerPanGesture } from "./owned-calendar-pager-gesture"
import type { PagerSlotSource } from "./owned-calendar-pager-slot"
import { pagingLog } from "./owned-calendar-paging-log"

// Critically damped (damping = 2·√stiffness): no oscillation, rest in ~200ms.
const SPRING = { stiffness: 900, damping: 60, mass: 1, overshootClamping: true }

type Jump = { index: PageIndex; animated: boolean }
// `origin` is the page a generation opened on: its slots rest there until
// the UI thread adopts the generation.
const openSpace = (spaceKey: string, index: PageIndex, generation: number) => ({
  spaceKey,
  generation,
  origin: index,
  center: index,
  settled: index,
  jump: null as Jump | null,
})

/**
 * The horizontal pager: a UI-thread pan over five recycled slots. `livePage`
 * is the continuous position in page units and `targetPage` the page it is
 * springing to; React hears only of a new target (to slide the window ahead)
 * and of a settle.
 */
export function useOwnedCalendarPager({
  space,
  anchorIndex,
  pageWidth,
  reduceMotion,
  scrollLocked,
  nativeScrollGesture,
  trackNativeTouch,
  onSettled,
  onCenterChange,
}: {
  space: PageSpace
  anchorIndex: PageIndex
  pageWidth: number
  reduceMotion: boolean
  scrollLocked: SharedValue<boolean>
  nativeScrollGesture: GestureType
  trackNativeTouch: (axis: "horizontal", down: boolean) => void
  onSettled: (index: PageIndex) => void
  onCenterChange: (index: PageIndex) => void
}) {
  const spaceKey = `${space.mode}:${space.firstWeekday}`
  const [stored, setState] = useState(() => openSpace(spaceKey, anchorIndex, 0))
  let state = stored
  if (stored.spaceKey !== spaceKey) {
    state = openSpace(spaceKey, anchorIndex, stored.generation + 1)
    setState(state)
  }
  const { generation, origin } = state

  const livePage = useSharedValue<number>(anchorIndex)
  const targetPage = useSharedValue<number>(anchorIndex)
  const activeGeneration = useSharedValue(0)
  const moving = useSharedValue(false)
  const frozen = useSharedValue(false)
  const listeners = useRef({ onSettled, onCenterChange })
  useLayoutEffect(() => {
    listeners.current = { onSettled, onCenterChange }
  })
  const reported = useRef({ spaceKey, index: anchorIndex })
  const appliedJump = useRef<Jump | null>(null)
  const mounted = useRef(true)
  useEffect(
    () => () => {
      mounted.current = false
      const retire = () => {
        "worklet"
        cancelAnimation(livePage)
        activeGeneration.set(-1)
      }
      scheduleOnUI(retire)
    },
    [activeGeneration, livePage],
  )

  const onTarget = (index: PageIndex) => {
    if (!mounted.current) return
    setState((c) =>
      c.generation !== generation || c.center === index
        ? c
        : { ...c, center: index },
    )
    listeners.current.onCenterChange(index)
  }
  const onSettle = (index: PageIndex) => {
    if (!mounted.current) return
    reported.current = { spaceKey, index }
    pagingLog.settle(index)
    setState((c) =>
      c.generation !== generation || (c.center === index && c.settled === index)
        ? c
        : { ...c, center: index, settled: index },
    )
    listeners.current.onCenterChange(index)
    listeners.current.onSettled(index)
  }

  const settleTo = (index: number, velocity: number) => {
    "worklet"
    if (activeGeneration.get() !== generation) return
    if (index !== targetPage.get()) scheduleOnRN(onTarget, index)
    targetPage.set(index)
    moving.set(true)
    livePage.set(
      withSpring(index, { ...SPRING, velocity }, (finished) => {
        if (!finished || activeGeneration.get() !== generation) return
        moving.set(false)
        scheduleOnRN(onSettle, index)
      }),
    )
  }

  const jumpTo = (index: number, animated: boolean) => {
    "worklet"
    if (activeGeneration.get() !== generation) return
    cancelAnimation(livePage)
    const distance = index - livePage.get()
    if (!animated) {
      livePage.set(index)
      targetPage.set(index)
      moving.set(false)
      scheduleOnRN(onSettle, index)
      return
    }
    // A distant jump approaches from the neighbouring page, which is mounted.
    if (Math.abs(distance) > 1) livePage.set(index - Math.sign(distance))
    settleTo(index, 0)
  }

  // A new space (Day ↔ Week) starts at rest on its origin, in one UI-thread step.
  useLayoutEffect(() => {
    const adopt = (nextGeneration: number, index: number) => {
      "worklet"
      cancelAnimation(livePage)
      livePage.set(index)
      targetPage.set(index)
      moving.set(false)
      frozen.set(false)
      activeGeneration.set(nextGeneration)
    }
    scheduleOnUI(adopt, generation, origin)
  }, [
    generation,
    origin,
    livePage,
    targetPage,
    moving,
    frozen,
    activeGeneration,
  ])

  // An anchor the pager did not report (Today, a date pick) is a jump.
  useEffect(() => {
    const last = reported.current
    reported.current = { spaceKey, index: anchorIndex }
    if (last.spaceKey !== spaceKey || last.index === anchorIndex) return
    const jump = { index: anchorIndex, animated: !reduceMotion }
    setState((c) =>
      c.generation !== generation ? c : { ...c, center: anchorIndex, jump },
    )
  }, [anchorIndex, generation, reduceMotion, spaceKey])

  // The jump runs once its window has committed, so its pages are mounted.
  useLayoutEffect(() => {
    const { jump } = state
    if (jump === null || appliedJump.current === jump) return
    appliedJump.current = jump
    scheduleOnUI(jumpTo, jump.index, jump.animated)
  })

  const panGesture = usePagerPanGesture({
    livePage,
    targetPage,
    moving,
    frozen,
    pageWidth,
    scrollLocked,
    nativeScrollGesture,
    trackNativeTouch,
    settleTo,
  })

  const mountedIndexes = Array.from(
    { length: 2 * MOUNTED_PAGE_RADIUS + 1 },
    (_, offset) => state.center - MOUNTED_PAGE_RADIUS + offset,
  )

  return {
    spaceKey,
    slotSource: {
      livePage,
      activeGeneration,
      generation,
      origin,
      pageWidth,
    } satisfies PagerSlotSource,
    panGesture,
    mountedIndexes,
    settled: state.settled,
    moving: state.center !== state.settled || state.settled !== anchorIndex,
    isMoving: () => moving.get(),
    step: (direction: -1 | 1, animated: boolean) => {
      setState((c) => {
        if (c.generation !== generation) return c
        const index = c.center + direction
        return { ...c, center: index, jump: { index, animated } }
      })
    },
  }
}
