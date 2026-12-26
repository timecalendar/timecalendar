import {
  type Href,
  router,
  useGlobalSearchParams,
  usePathname,
} from "expo-router"
import { useEffect, useRef } from "react"

import type { EventDate } from "@/features/calendar/data"

import {
  useWorkspaceActions,
  useWorkspaceLayout,
  useWorkspaceState,
  type WorkspaceActions,
  type WorkspaceState,
} from "./store"
import type { CompanionKind, WorkspaceSection } from "./types"
import { eventDetailsHref } from "./use-workspace-navigation"

export type ContinuityWorkspaceSnapshot = Pick<
  WorkspaceState,
  | "activeSection"
  | "companion"
  | "selectedEventUid"
  | "selectedEventDay"
  | "focusedDayKey"
>

export type ContinuityTransitionInput = {
  readonly wasSplitView: boolean
  readonly isSplitView: boolean
  readonly pathname: string
  /** The `day` of the page of an event. The path does not have it. */
  readonly day?: string | undefined
  readonly state: ContinuityWorkspaceSnapshot
}

export type ContinuityTransition =
  | { readonly kind: "noop" }
  | {
      readonly kind: "unfold-to-event"
      readonly date: EventDate
    }
  | {
      readonly kind: "unfold-to-section"
      readonly section: Extract<
        WorkspaceSection,
        "tasks" | "activity" | "subjects"
      >
    }
  | {
      readonly kind: "unfold-to-companion"
      readonly companion: Extract<CompanionKind, "search">
    }
  | {
      readonly kind: "fold-push"
      readonly href: Href
    }
  | {
      readonly kind: "fold-navigate"
      readonly href: Href
    }

const EVENT_DETAILS_PATTERN = /^\/event-details\/([^/]+)\/?$/

function parseEventDetailsUid(pathname: string): string | null {
  const match = EVENT_DETAILS_PATTERN.exec(pathname)
  const encodedUid = match?.[1]
  if (encodedUid === undefined || encodedUid.length === 0) {
    return null
  }
  try {
    return decodeURIComponent(encodedUid)
  } catch {
    return encodedUid
  }
}

function isWorkspaceTabsPathname(pathname: string): boolean {
  return (
    pathname === "/" ||
    pathname === "/calendar" ||
    pathname === "/settings" ||
    pathname.startsWith("/(tabs)")
  )
}

/**
 * Pure continuity planner for compact ↔ split-view transitions (unfolding or
 * folding a foldable device, or resizing an iPad Split View window).
 *
 * Modals, forms, and onboarding routes are never dismissed or hijacked.
 */
export function resolveContinuityTransition(
  input: ContinuityTransitionInput,
): ContinuityTransition {
  if (input.wasSplitView === input.isSplitView) {
    return { kind: "noop" }
  }

  // Unfold / Expand: compact → splitView
  if (!input.wasSplitView && input.isSplitView) {
    const eventUid = parseEventDetailsUid(input.pathname)
    if (eventUid !== null) {
      return {
        kind: "unfold-to-event",
        date: { uid: eventUid, day: input.day },
      }
    }
    if (input.pathname === "/tasks") {
      return { kind: "unfold-to-section", section: "tasks" }
    }
    if (input.pathname === "/activity") {
      return { kind: "unfold-to-section", section: "activity" }
    }
    if (input.pathname === "/subjects") {
      return { kind: "unfold-to-section", section: "subjects" }
    }
    if (input.pathname === "/search") {
      return { kind: "unfold-to-companion", companion: "search" }
    }
    return { kind: "noop" }
  }

  // Fold / Collapse: splitView → compact
  if (!isWorkspaceTabsPathname(input.pathname)) {
    return { kind: "noop" }
  }

  const { state } = input

  if (state.companion === "inspector" && state.selectedEventUid !== null) {
    return {
      kind: "fold-push",
      href: eventDetailsHref({
        uid: state.selectedEventUid,
        day: state.selectedEventDay,
      }),
    }
  }
  if (state.companion === "search") {
    return { kind: "fold-push", href: "/search" }
  }
  if (state.activeSection === "tasks") {
    return { kind: "fold-push", href: "/tasks" }
  }
  if (state.activeSection === "activity") {
    return { kind: "fold-push", href: "/activity" }
  }
  if (state.activeSection === "subjects") {
    return { kind: "fold-push", href: "/subjects" }
  }
  if (state.activeSection === "calendar") {
    if (state.focusedDayKey !== null) {
      return {
        kind: "fold-navigate",
        href: {
          pathname: "/(tabs)/calendar",
          params: { focusDate: state.focusedDayKey },
        },
      }
    }
    return { kind: "fold-navigate", href: "/(tabs)/calendar" }
  }
  if (state.activeSection === "settings") {
    return { kind: "fold-navigate", href: "/(tabs)/settings" }
  }

  return { kind: "noop" }
}

function collapseCompactStack(): void {
  if (typeof router.canDismiss === "function" && router.canDismiss()) {
    router.dismissAll()
  } else {
    router.replace("/")
  }
}

function applyContinuityTransition(
  transition: ContinuityTransition,
  actions: WorkspaceActions,
): void {
  switch (transition.kind) {
    case "noop":
      return
    case "unfold-to-event":
      actions.selectEvent(transition.date, { openInspector: true })
      actions.setActiveSection("calendar")
      collapseCompactStack()
      return
    case "unfold-to-section":
      actions.setActiveSection(transition.section)
      collapseCompactStack()
      return
    case "unfold-to-companion":
      actions.setCompanion(transition.companion)
      collapseCompactStack()
      return
    case "fold-push":
      router.push(transition.href)
      return
    case "fold-navigate":
      router.navigate(transition.href)
      return
  }
}

/**
 * Headless runtime mounted inside `WorkspaceProvider` / `RootLayout` that keeps
 * the student's place when unfolding/folding a foldable device or resizing an
 * iPad Split View window across the compact ↔ split-view threshold.
 */
export function WorkspaceContinuityCoordinator() {
  const layout = useWorkspaceLayout()
  const state = useWorkspaceState()
  const actions = useWorkspaceActions()
  const pathname = usePathname()
  const { day } = useGlobalSearchParams<{ day?: string }>()

  const prevUsesSplitViewRef = useRef(layout.usesSplitView)

  useEffect(() => {
    const wasSplitView = prevUsesSplitViewRef.current
    const isSplitView = layout.usesSplitView
    if (wasSplitView === isSplitView) {
      return
    }
    prevUsesSplitViewRef.current = isSplitView

    const transition = resolveContinuityTransition({
      wasSplitView,
      isSplitView,
      pathname,
      day,
      state,
    })
    applyContinuityTransition(transition, actions)
  }, [layout.usesSplitView, pathname, day, state, actions])

  return null
}
