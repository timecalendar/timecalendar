import { type ReactNode, useEffect, useRef, useState } from "react"
import { Keyboard, StyleSheet } from "react-native"
import { Gesture, GestureDetector } from "react-native-gesture-handler"
import Animated, {
  cancelAnimation,
  type SharedValue,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from "react-native-reanimated"
import { scheduleOnRN } from "react-native-worklets"

import { useListPalette } from "@/components/chrome"
import { groupedRadius, haptics } from "@/design"
import { useColorScheme } from "@/hooks/use-color-scheme"
import { useReducedMotion } from "@/hooks/use-reduced-motion"
import { Elevation } from "@/theme"

import {
  applyOrder,
  clampTranslation,
  isOrderSettled,
  moveEntry,
  settleTranslation,
  siblingShift,
  slotOffsets,
  targetIndex,
} from "./reorder-math"

// Long-press-to-drag reordering for the checklist rows, the Reminders / Google
// Tasks gesture: hold a row ~250 ms and it lifts under the finger; dragging it
// slides the rows it passes out of the way; letting go settles it into its slot
// and persists the order. A shorter touch is untouched: a tap still checks or
// edits, a quick vertical drag still scrolls the page (the pan fails after
// ~10 pt of travel before the hold completes), and a horizontal swipe still
// opens the row's Delete action at once.
//
// Everything that moves runs on the UI thread from shared values. React only
// renders at the edges: the screen locks its scroll at the lift and unlocks it
// at the release, and the list re-renders once the dropped row has settled.
//
// Zero-flicker hand-off: after the settle, every row that changed slot is still
// drawn at its old layout position plus a transform. Re-rendering those same
// views in the new order would mount the new layout while Reanimated re-applies
// the stale transforms (its commit hook merges the last animated values into
// every React commit), so the rows would jump for a frame. Instead the drop
// render remounts exactly the rows that changed slot, under a new key: fresh
// views carry no animated history, the old ones leave in the same commit, and
// the swap is atomic. Rows outside the moved span keep their identity.

/** How long a row is held before it lifts; a shorter touch taps, scrolls or swipes. */
const LIFT_DELAY_MS = 250
const LIFT_SCALE = 1.02
const LIFTED_Z_INDEX = 10

// The lift pops a touch (ζ ≈ 0.8), like a platter picked up.
const LIFT_SPRING = { stiffness: 500, damping: 36, mass: 1 }
// The drop lands without a bounce (ζ ≈ 1). The rows making way are critically
// damped too but quicker (higher ω), so a sibling that started sliding at the
// release is already at rest when the landed row commits and remounts.
const DROP_SPRING = { stiffness: 350, damping: 37, mass: 1 }
const SHIFT_SPRING = { stiffness: 450, damping: 42, mass: 1 }

const IDLE = 0
const LIFTED = 1
const DROPPING = 2

type Snapshot = {
  order: string[]
  heights: number[]
  offsets: number[]
  totalHeight: number
}

/**
 * The drag's UI-thread state and its JS-thread callbacks, shared by every row.
 * Every input is a shared value, a state setter or a ref, so the React
 * Compiler keeps it (and each row's gesture) stable for the whole touch — a
 * gesture rebuilt mid-drag would reconfigure the recognizer under the finger.
 */
export type ChecklistDrag = {
  /** The displayed order the next lift snapshots. */
  order: SharedValue<string[]>
  /** Each row's measured height, by uuid. */
  heights: SharedValue<Record<string, number>>
  phase: SharedValue<number>
  /** Bumped by every lift; a row is lifted only while this is newer than the
   * last drop React committed. */
  dragId: SharedValue<number>
  active: SharedValue<string | null>
  snapshot: SharedValue<Snapshot>
  from: SharedValue<number>
  to: SharedValue<number>
  translation: SharedValue<number>
  lift: SharedValue<number>
  measure: (uuid: string, height: number) => void
  onLift: () => void
  onSlotChange: () => void
  onRelease: () => void
  onDrop: (order: string[], from: number, to: number, dragId: number) => void
}

type Committed = {
  /** The last drop React rendered. */
  dragId: number
  /** The dropped order, shown until the live read lists it. */
  pending: readonly string[] | null
  /** Bumped per row each time a drop moved it, remounting it in place. */
  generations: Readonly<Record<string, number>>
}

export function useChecklistReorder<T extends { uuid: string }>({
  items,
  onReorder,
  onActiveChange,
}: {
  items: readonly T[]
  /** Persists a dropped order; resolves true iff it persisted. */
  onReorder: (order: readonly string[]) => Promise<boolean>
  /** A drag lifted (true) or let go (false) — the screen locks its scroll. */
  onActiveChange?: ((active: boolean) => void) | undefined
}) {
  // Unknown (null) reads as reduced, as the calendar does.
  const reduceMotion = useReducedMotion() !== false
  const [committed, setCommitted] = useState<Committed>({
    dragId: 0,
    pending: null,
    generations: {},
  })

  // The dropped order stands in for the live read until the write re-emits it
  // (or an add / delete supersedes it). Retiring it is derived from this
  // render's live read, so it happens before anything paints.
  const liveUuids = items.map((item) => item.uuid)
  const pendingSettled =
    committed.pending !== null && isOrderSettled(liveUuids, committed.pending)
  if (pendingSettled) setCommitted({ ...committed, pending: null })
  const rows = applyOrder(items, pendingSettled ? null : committed.pending)
  const uuids = rows.map((row) => row.uuid)

  const order = useSharedValue<string[]>([])
  const heights = useSharedValue<Record<string, number>>({})
  const phase = useSharedValue(IDLE)
  const dragId = useSharedValue(0)
  const active = useSharedValue<string | null>(null)
  const snapshot = useSharedValue<Snapshot>({
    order: [],
    heights: [],
    offsets: [],
    totalHeight: 0,
  })
  const from = useSharedValue(0)
  const to = useSharedValue(0)
  const translation = useSharedValue(0)
  const lift = useSharedValue(0)

  // The callbacks the gestures hold must keep their identity for the whole
  // touch (the React Compiler memoizes them on stable inputs only), so they
  // read the latest props through this ref.
  const latest = useRef({ onReorder, onActiveChange })
  useEffect(() => {
    latest.current = { onReorder, onActiveChange }
  })

  // Every row's height, kept on the JS side and published whole, so a burst of
  // layouts (the first mount, a reflow) never loses an update.
  const measured = useRef<Record<string, number>>({})
  const measure = (uuid: string, height: number) => {
    if (measured.current[uuid] === height) return
    measured.current = { ...measured.current, [uuid]: height }
    heights.set(measured.current)
  }

  const onLift = () => {
    haptics.impactMedium()
    Keyboard.dismiss()
    latest.current.onActiveChange?.(true)
  }

  const onRelease = () => {
    latest.current.onActiveChange?.(false)
  }

  const onDrop = (
    dropped: string[],
    start: number,
    target: number,
    id: number,
  ) => {
    if (start === target) {
      setCommitted((previous) => ({ ...previous, dragId: id }))
      return
    }
    const next = moveEntry(dropped, start, target)
    const moved = next.slice(
      Math.min(start, target),
      Math.max(start, target) + 1,
    )
    setCommitted((previous) => {
      const generations = { ...previous.generations }
      for (const uuid of moved) generations[uuid] = (generations[uuid] ?? 0) + 1
      return { dragId: id, pending: next, generations }
    })
    void latest.current.onReorder(next).then((persisted) => {
      // A write the store refused: show its order again, not ours.
      if (!persisted)
        setCommitted((previous) =>
          previous.pending === next ? { ...previous, pending: null } : previous,
        )
    })
  }

  // The order the next lift snapshots, then — only once that order is on the
  // UI thread — the release that lets another row lift (effects run in order).
  useEffect(() => {
    order.set(uuids)
  }, [order, uuids])
  useEffect(() => {
    phase.set(IDLE)
  }, [phase, committed.dragId])

  const drag: ChecklistDrag = {
    order,
    heights,
    phase,
    dragId,
    active,
    snapshot,
    from,
    to,
    translation,
    lift,
    measure,
    onLift,
    onSlotChange: haptics.selection,
    onRelease,
    onDrop,
  }

  return {
    rows,
    /** A row's key: its uuid, plus how many drops moved it. */
    rowKey: (uuid: string) => `${uuid}:${committed.generations[uuid] ?? 0}`,
    drag,
    committedDragId: committed.dragId,
    reduceMotion,
  }
}

/**
 * One checklist row's drag slot: the long-press pan, the lift (scale, shadow
 * plate, rounded platter) and the slide that makes way for another row.
 */
export function ReorderableRow({
  uuid,
  drag,
  committedDragId,
  reduceMotion,
  enabled,
  testID,
  children,
}: {
  uuid: string
  drag: ChecklistDrag
  committedDragId: number
  reduceMotion: boolean
  /** False while the row cannot lift: a lone item, or a note being edited
   * (a hold there places the text cursor, as in Reminders). */
  enabled: boolean
  testID: string
  children: ReactNode
}) {
  const palette = useListPalette()
  const scheme = useColorScheme() === "dark" ? "dark" : "light"
  const radius = groupedRadius()
  const shift = useSharedValue(0)
  const {
    order,
    heights,
    phase,
    dragId,
    active,
    snapshot,
    from,
    to,
    translation,
    lift,
  } = drag

  // A resting row slides out of the lifted row's way as its target slot moves.
  useEffect(
    () => () => {
      cancelAnimation(shift)
    },
    [shift],
  )

  useAnimatedReaction(
    () => {
      if (dragId.get() <= committedDragId) return 0
      const lifted = active.get()
      if (lifted === null || lifted === uuid) return 0
      const { order: slots, heights: slotHeights } = snapshot.get()
      const start = from.get()
      return siblingShift(
        slots.indexOf(uuid),
        start,
        to.get(),
        slotHeights[start] ?? 0,
      )
    },
    (target, previous) => {
      if (target === (previous ?? 0)) return
      shift.set(reduceMotion ? target : withSpring(target, SHIFT_SPRING))
    },
  )

  const slotStyle = useAnimatedStyle(() => {
    const lifted = dragId.get() > committedDragId && active.get() === uuid
    const progress = lifted ? lift.get() : 0
    return {
      zIndex: lifted ? LIFTED_Z_INDEX : 0,
      transform: [
        { translateY: lifted ? translation.get() : shift.get() },
        { scale: 1 + (LIFT_SCALE - 1) * progress },
      ],
    }
  })

  // The shadow plate fades in under the lifted row; the row's own content is
  // clipped to the card's corner radius so it reads as a picked-up platter.
  const plateStyle = useAnimatedStyle(() => ({
    opacity:
      dragId.get() > committedDragId && active.get() === uuid ? lift.get() : 0,
  }))
  const clipStyle = useAnimatedStyle(() => ({
    borderRadius:
      dragId.get() > committedDragId && active.get() === uuid
        ? radius * lift.get()
        : 0,
  }))

  const { measure, onLift, onSlotChange, onRelease, onDrop } = drag
  const gesture = Gesture.Pan()
    .withTestId(`${testID}-drag`)
    .enabled(enabled)
    .activateAfterLongPress(LIFT_DELAY_MS)
    .onStart(() => {
      // A previous drop still settling: this hold does nothing.
      if (phase.get() !== IDLE) return
      const ordered = order.get()
      const index = ordered.indexOf(uuid)
      if (index === -1) return
      const measuredHeights = heights.get()
      const slotHeights = ordered.map((id) => measuredHeights[id] ?? 0)
      const offsets = slotOffsets(slotHeights)
      let totalHeight = 0
      for (const h of slotHeights) totalHeight += h
      snapshot.set({
        order: ordered,
        heights: slotHeights,
        offsets,
        totalHeight,
      })
      from.set(index)
      to.set(index)
      translation.set(0)
      active.set(uuid)
      dragId.set(dragId.get() + 1)
      phase.set(LIFTED)
      lift.set(reduceMotion ? 1 : withSpring(1, LIFT_SPRING))
      scheduleOnRN(onLift)
    })
    .onUpdate((event) => {
      if (phase.get() !== LIFTED || active.get() !== uuid) return
      const { heights: slotHeights, offsets, totalHeight } = snapshot.get()
      const start = from.get()
      const travel = clampTranslation(
        slotHeights,
        start,
        event.translationY,
        offsets,
        totalHeight,
      )
      translation.set(travel)
      const target = targetIndex(slotHeights, start, travel, offsets)
      if (target !== to.get()) {
        to.set(target)
        scheduleOnRN(onSlotChange)
      }
    })
    .onFinalize((_event, success) => {
      if (phase.get() !== LIFTED || active.get() !== uuid) return
      phase.set(DROPPING)
      const { order: dropped, heights: slotHeights } = snapshot.get()
      const start = from.get()
      // An interrupted drag (a call, a system gesture) puts the row back.
      const target = success ? to.get() : start
      to.set(target)
      const id = dragId.get()
      const landing = settleTranslation(slotHeights, start, target)
      scheduleOnRN(onRelease)
      if (reduceMotion) {
        lift.set(0)
        translation.set(landing)
        scheduleOnRN(onDrop, dropped, start, target, id)
        return
      }
      lift.set(withSpring(0, DROP_SPRING))
      translation.set(
        withSpring(landing, DROP_SPRING, () => {
          scheduleOnRN(onDrop, dropped, start, target, id)
        }),
      )
    })

  return (
    <GestureDetector gesture={gesture}>
      <Animated.View
        testID={testID}
        onLayout={(event) => measure(uuid, event.nativeEvent.layout.height)}
        style={slotStyle}
      >
        <Animated.View
          style={[
            styles.plate,
            {
              borderRadius: radius,
              backgroundColor: palette.surface,
              boxShadow: Elevation.raised[scheme],
            },
            plateStyle,
          ]}
        />
        <Animated.View style={[styles.clip, clipStyle]}>
          {children}
        </Animated.View>
      </Animated.View>
    </GestureDetector>
  )
}

const styles = StyleSheet.create({
  plate: { ...StyleSheet.absoluteFill, pointerEvents: "none" },
  clip: { overflow: "hidden" },
})
