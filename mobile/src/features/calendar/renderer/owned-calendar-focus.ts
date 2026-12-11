import {
  type ComponentRef,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from "react"
import {
  AccessibilityInfo,
  findNodeHandle,
  type Text,
  type View,
} from "react-native"
import type { SharedValue } from "react-native-reanimated"

import type { PageColumnV1 } from "@/features/calendar/data"

type ViewInstance = ComponentRef<typeof View>
type TextInstance = ComponentRef<typeof Text>

type FocusTarget = { node: ViewInstance; dateKey: string; minute: number }
type FocusMemory = { key: string; dateKey: string }
export type CalendarPageTitleTarget = {
  node: TextInstance
  label: string
  contextHeading: string
  pageKey: string
}

function requestRestoredFocus({
  targets,
  headings,
  pageTitleTarget,
  heading,
  pageKey,
  currentColumns,
  lastFocused,
  lastRestore,
  restoreKey,
  pixelsPerHour,
  scrollTo,
  isCurrent,
  onFocused,
}: {
  targets: Map<string, FocusTarget>
  headings: Map<string, ViewInstance>
  pageTitleTarget: CalendarPageTitleTarget | null | undefined
  heading: string
  pageKey: string
  currentColumns: readonly {
    key: string
    tiles: readonly { key: string }[]
  }[]
  lastFocused: { current: FocusMemory | null }
  lastRestore: { current: string | null }
  restoreKey: string
  pixelsPerHour: number
  scrollTo: (y: number) => void
  isCurrent: () => boolean
  onFocused: (titleFocused: boolean) => void
}): number | "waiting" | null {
  if (lastRestore.current === restoreKey || lastFocused.current === null)
    return null
  const last = lastFocused.current
  const target = targets.get(last.key)
  const identityPresent = currentColumns.some((column) =>
    column.tiles.some((tile) => tile.key === last.key),
  )
  const datePresent = currentColumns.some(
    (column) => column.key === last.dateKey,
  )
  if (identityPresent && target === undefined) return "waiting"
  const dateNode = datePresent ? headings.get(last.dateKey) : undefined
  if (datePresent && target === undefined && !dateNode) return "waiting"
  const title =
    pageTitleTarget?.pageKey === pageKey &&
    pageTitleTarget.contextHeading === heading &&
    pageTitleTarget.label.includes(heading)
      ? pageTitleTarget
      : null
  const node = target?.node ?? dateNode ?? title?.node
  if (node === null || node === undefined) return "waiting"
  const titleFocused = node === title?.node
  if (target !== undefined)
    scrollTo(Math.max(0, (target.minute / 60) * pixelsPerHour - 96))
  return requestAnimationFrame(() => {
    if (!isCurrent() || lastRestore.current === restoreKey) return
    const handle = findNodeHandle(node)
    if (handle != null) {
      lastRestore.current = restoreKey
      AccessibilityInfo.setAccessibilityFocus(handle)
      onFocused(titleFocused)
    }
  })
}

/** Remembers the focused event and returns focus on a committed page or route visit. */
export function useCalendarFocusRestoration({
  committedKey,
  currentColumns,
  contextReady,
  pageSettled = contextReady,
  routeFocused,
  pageTitleTarget,
  heading,
  onContextSettled,
  pixelsPerHour,
  scrollTo,
}: {
  committedKey: string
  currentColumns: readonly PageColumnV1[]
  /** The committed page settled with its events (`ready`): it can remember focus. */
  contextReady: boolean
  /**
   * The committed page settled, its read finished either way: an error page
   * still takes focus (its title) and announces its context.
   */
  pageSettled?: boolean
  routeFocused: boolean | undefined
  pageTitleTarget: CalendarPageTitleTarget | null | undefined
  heading: string
  onContextSettled:
    | ((pageKey: string, titleFocused: boolean) => void)
    | undefined
  pixelsPerHour: SharedValue<number>
  scrollTo: (offset: number) => void
}) {
  const [targets] = useState(() => new Map<string, FocusTarget>())
  const [headings] = useState(() => new Map<string, ViewInstance>())
  const lastFocused = useRef<FocusMemory | null>(null)
  const lastRestore = useRef<string | null>(null)
  const lastAnnounced = useRef<string | null>(null)
  const visit = useRef(0)
  const wasFocused = useRef(false)
  const restoredKey = useRef(committedKey)
  // Read by the stable callbacks, so a commit (a pan start, a settle) never
  // hands every page new handlers.
  const live = useRef({ committedKey, contextReady, routeFocused })
  useLayoutEffect(() => {
    live.current = { committedKey, contextReady, routeFocused }
  })

  const registerTarget = (
    key: string,
    dateKey: string,
    minute: number,
    node: ViewInstance | null,
  ) => {
    if (node === null) targets.delete(key)
    else if (!targets.has(key)) targets.set(key, { node, dateKey, minute })
  }
  const rememberTarget = (key: string, dateKey: string, pageKey: string) => {
    const current = live.current
    if (
      pageKey !== current.committedKey ||
      !current.contextReady ||
      current.routeFocused === false ||
      targets.get(key)?.dateKey !== dateKey
    )
      return
    lastFocused.current = { key, dateKey }
    // The user is already where focus would return: a later update of this
    // visit (new columns, a page title) must not pull focus or scroll back.
    lastRestore.current = `${current.committedKey}:${visit.current}`
  }
  // Returns the unregister cleanup (a React 19 ref cleanup), which removes the
  // entry only while it still holds this node: a slot leaving the committed
  // page must not strand its native view in the map, and must not evict the
  // heading another slot registered for the same day since.
  const registerHeading = (dateKey: string, node: ViewInstance) => {
    headings.set(dateKey, node)
    return () => {
      if (headings.get(dateKey) === node) headings.delete(dateKey)
    }
  }
  const forgetFocus = () => {
    lastFocused.current = null
  }

  const isRestorationCurrent = useEffectEvent(
    (restoreKey: string) =>
      routeFocused !== false &&
      pageSettled &&
      `${committedKey}:${visit.current}` === restoreKey,
  )

  const restore = useEffectEvent(
    (
      restoreKey: string,
      isCurrent: () => boolean,
      onFocused: (titleFocused: boolean) => void,
    ) => {
      if (!isRestorationCurrent(restoreKey)) return "waiting"
      return requestRestoredFocus({
        targets,
        headings,
        pageTitleTarget,
        heading,
        pageKey: committedKey,
        currentColumns,
        lastFocused,
        lastRestore,
        restoreKey,
        pixelsPerHour: pixelsPerHour.get(),
        scrollTo,
        isCurrent,
        onFocused,
      })
    },
  )

  useEffect(() => {
    // A new committed page (an error or loading one included) restores and
    // announces afresh: W1 → W2 (error) → W1 must return focus to W1.
    if (restoredKey.current !== committedKey) {
      restoredKey.current = committedKey
      lastRestore.current = null
      lastAnnounced.current = null
    }
    if (routeFocused === false) {
      wasFocused.current = false
      return
    }
    if (!wasFocused.current) {
      wasFocused.current = true
      visit.current += 1
    }
    if (!pageSettled) return
    let active = true
    const restoreKey = `${committedKey}:${visit.current}`
    // Nothing to return to on arrival: this visit's later updates must not
    // spontaneously restore a focus the user only gives afterwards.
    if (lastFocused.current === null) lastRestore.current = restoreKey
    const onFocused = (titleFocused: boolean) => {
      if (lastAnnounced.current === committedKey) return
      lastAnnounced.current = committedKey
      onContextSettled?.(committedKey, titleFocused)
    }
    const frame = restore(
      restoreKey,
      () => active && isRestorationCurrent(restoreKey),
      onFocused,
    )
    if (frame === "waiting") return
    if (frame !== null) {
      return () => {
        active = false
        cancelAnimationFrame(frame)
      }
    }
    if (lastAnnounced.current === committedKey) return
    onFocused(false)
  }, [
    committedKey,
    currentColumns,
    heading,
    onContextSettled,
    pageSettled,
    pageTitleTarget,
    routeFocused,
  ])

  return { registerTarget, rememberTarget, registerHeading, forgetFocus }
}
