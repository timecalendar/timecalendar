import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react"
import { AppState } from "react-native"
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
  // A finger is dragging the pager (between the pan's start and finalize).
  panning: false,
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
  // The UI thread reads the page width from a shared value, so a resize moves
  // the slots and the pan without re-creating their mappers or the gesture.
  const pageWidthShared = useSharedValue(pageWidth)
  useLayoutEffect(() => {
    pageWidthShared.set(pageWidth)
  }, [pageWidth, pageWidthShared])
  const listeners = useRef({ onSettled, onCenterChange })
  // The generation (and its space) React last committed: a target or settle
  // reported for any other generation belongs to a retired space.
  const generationRef = useRef({ generation, spaceKey })
  useLayoutEffect(() => {
    listeners.current = { onSettled, onCenterChange }
    generationRef.current = { generation, spaceKey }
  })
  const reported = useRef({ spaceKey, index: anchorIndex })
  const appliedJump = useRef<Jump | null>(null)
  const mounted = useRef(true)
  // Where the pager rests in the generation React last committed.
  const restingRef = useRef({ generation, index: state.settled })
  useLayoutEffect(() => {
    restingRef.current = { generation, index: state.settled }
  })
  useEffect(() => {
    // A StrictMode or Fast Refresh replay runs the cleanup then this setup
    // again on the same refs: the pager is mounted once more.
    mounted.current = true
    // Fast Refresh replays layout effects (the adoption) before this cleanup
    // retires the pager on the UI thread: a retired pager adopts again, at
    // rest on its settled page, or it would never page again.
    const { generation: restingGeneration, index } = restingRef.current
    const revive = () => {
      "worklet"
      if (activeGeneration.get() >= 0) return
      livePage.set(index)
      targetPage.set(index)
      moving.set(false)
      frozen.set(false)
      activeGeneration.set(restingGeneration)
    }
    scheduleOnUI(revive)
    return () => {
      mounted.current = false
      const retire = () => {
        "worklet"
        cancelAnimation(livePage)
        activeGeneration.set(-1)
      }
      scheduleOnUI(retire)
    }
  }, [activeGeneration, frozen, livePage, moving, targetPage])

  // Stable across renders: the UI-thread worklets and the gesture capture
  // these once, so a commit never re-creates them mid-touch.
  const bridge = useMemo(() => {
    const isCurrent = (sourceGeneration: number) =>
      mounted.current && sourceGeneration === generationRef.current.generation
    const onTarget = (index: PageIndex, sourceGeneration: number) => {
      if (!isCurrent(sourceGeneration)) return
      setState((c) =>
        c.generation !== sourceGeneration || c.center === index
          ? c
          : { ...c, center: index },
      )
      listeners.current.onCenterChange(index)
    }
    const onSettle = (index: PageIndex, sourceGeneration: number) => {
      if (!isCurrent(sourceGeneration)) return
      reported.current = { spaceKey: generationRef.current.spaceKey, index }
      pagingLog.settle(index)
      setState((c) =>
        c.generation !== sourceGeneration ||
        (c.center === index && c.settled === index)
          ? c
          : { ...c, center: index, settled: index },
      )
      listeners.current.onCenterChange(index)
      listeners.current.onSettled(index)
    }
    const onPanActive = (active: boolean, sourceGeneration: number) => {
      if (!mounted.current) return
      setState((c) =>
        c.generation !== sourceGeneration || c.panning === active
          ? c
          : { ...c, panning: active },
      )
    }
    return { onTarget, onSettle, onPanActive }
  }, [])

  const settleTo = useMemo(() => {
    const { onTarget, onSettle } = bridge
    // Settles in the generation the UI thread runs: a spring of a retired
    // generation reports nothing.
    const settleToWorklet = (index: number, velocity: number) => {
      "worklet"
      const sourceGeneration = activeGeneration.get()
      if (sourceGeneration < 0) return
      if (index !== targetPage.get())
        scheduleOnRN(onTarget, index, sourceGeneration)
      targetPage.set(index)
      moving.set(true)
      livePage.set(
        withSpring(index, { ...SPRING, velocity }, (finished) => {
          if (!finished || activeGeneration.get() !== sourceGeneration) return
          moving.set(false)
          scheduleOnRN(onSettle, index, sourceGeneration)
        }),
      )
    }
    return settleToWorklet
  }, [activeGeneration, bridge, livePage, moving, targetPage])

  const { panGesture, resetPan } = usePagerPanGesture({
    livePage,
    targetPage,
    moving,
    frozen,
    activeGeneration,
    pageWidth: pageWidthShared,
    scrollLocked,
    nativeScrollGesture,
    trackNativeTouch,
    settleTo,
    onPanActive: bridge.onPanActive,
  })

  const jumpTo = useMemo(() => {
    const { onSettle } = bridge
    const jumpToWorklet = (
      index: number,
      animated: boolean,
      sourceGeneration: number,
    ) => {
      "worklet"
      if (activeGeneration.get() !== sourceGeneration) return
      // An external jump (Today, a date pick) retires a pan in flight: its
      // next update would drag the pager onto unmounted pages, and its
      // release would override the jump.
      resetPan()
      frozen.set(false)
      cancelAnimation(livePage)
      const distance = index - livePage.get()
      if (!animated) {
        livePage.set(index)
        targetPage.set(index)
        moving.set(false)
        scheduleOnRN(onSettle, index, sourceGeneration)
        return
      }
      // A distant jump approaches from the neighbouring page, which is mounted.
      if (Math.abs(distance) > 1) livePage.set(index - Math.sign(distance))
      settleTo(index, 0)
    }
    return jumpToWorklet
  }, [
    activeGeneration,
    bridge,
    frozen,
    livePage,
    moving,
    resetPan,
    settleTo,
    targetPage,
  ])

  // Leaving the foreground may swallow the finger's end events: a pan in
  // flight (or a finger holding a moving pager) would strand the pager
  // mid-page with `moving` held. It lands on its target page at once
  // instead, and reports that settle. A released spring needs no finger and
  // lands by itself.
  useEffect(() => {
    const suspend = () => {
      "worklet"
      const sourceGeneration = activeGeneration.get()
      if (sourceGeneration < 0) return
      const held = frozen.get()
      const panning = resetPan()
      frozen.set(false)
      if (panning || held) jumpTo(targetPage.get(), false, sourceGeneration)
    }
    const subscription = AppState.addEventListener("change", (appState) => {
      if (appState !== "active") scheduleOnUI(suspend)
    })
    return () => subscription.remove()
  }, [activeGeneration, frozen, jumpTo, moving, resetPan, targetPage])

  // A new space (Day ↔ Week) starts at rest on its origin, in one UI-thread step.
  useLayoutEffect(() => {
    const adopt = (nextGeneration: number, index: number) => {
      "worklet"
      // A touch of the retired space no longer holds the pan or the lock.
      if (activeGeneration.get() !== nextGeneration) resetPan()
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
    resetPan,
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
    scheduleOnUI(jumpTo, jump.index, jump.animated, generation)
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
      pageWidthShared,
    } satisfies PagerSlotSource,
    panGesture,
    mountedIndexes,
    settled: state.settled,
    // A finger dragging the pager is motion too, before any target moves.
    moving:
      state.center !== state.settled ||
      state.settled !== anchorIndex ||
      state.panning,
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
