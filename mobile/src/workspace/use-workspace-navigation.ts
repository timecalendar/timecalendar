import { type Href, router } from "expo-router"

import type { EventDate } from "@/features/calendar/data"

import { useWorkspaceActions, useWorkspaceLayout } from "./store"
import type { PersonalEventPrefill } from "./types"

export function eventDetailsHref({ uid, day }: EventDate): Href {
  const search = day === undefined ? "" : `?day=${day}`
  return `/event-details/${encodeURIComponent(uid)}${search}` as Href
}

/**
 * Single intent-driven navigation hook used by all feature views.
 *
 * Feature screens never branch on platform or screen width: they call
 * `openEvent`, `openTasks`, `openActivity`, `openSubjects`, `openSearch`, or
 * `openCalendar`. In compact width this pushes Expo Router routes as before; in
 * medium/expanded widths (iPad, iPhone Duo inner, Android foldables/tablets) it
 * updates the workspace shell in-place so the student keeps spatial context.
 */
export function useWorkspaceNavigation() {
  const layout = useWorkspaceLayout()
  const actions = useWorkspaceActions()

  return {
    openEvent: (
      date: EventDate,
      options?: { readonly dayKey?: string | undefined },
    ) => {
      if (layout.usesSplitView) {
        actions.selectEvent(date, {
          dayKey: options?.dayKey,
          openInspector: true,
        })
        return
      }
      // Record the active event even in compact mode so unfolding mid-session
      // seamlessly opens Calendar + Inspector on this exact event.
      actions.selectEvent(date, {
        dayKey: options?.dayKey,
        openInspector: false,
      })
      router.push(eventDetailsHref(date))
    },

    openTasks: (options?: { readonly asCompanion?: boolean }) => {
      if (layout.usesSplitView) {
        if (options?.asCompanion) {
          actions.setCompanion("tasks")
        } else {
          actions.setActiveSection("tasks")
        }
        return
      }
      router.push("/tasks")
    },

    openActivity: (options?: { readonly asCompanion?: boolean }) => {
      if (layout.usesSplitView) {
        if (options?.asCompanion) {
          actions.setCompanion("activity")
        } else {
          actions.setActiveSection("activity")
        }
        return
      }
      router.push("/activity")
    },

    openSubjects: () => {
      if (layout.usesSplitView) {
        actions.setActiveSection("subjects")
        return
      }
      router.push("/subjects")
    },

    openSearch: () => {
      if (layout.usesSplitView) {
        actions.setCompanion("search")
        return
      }
      router.push("/search")
    },

    openCalendar: (dayKey?: string) => {
      if (layout.usesSplitView) {
        if (dayKey !== undefined) actions.focusCalendarDay(dayKey)
        actions.setActiveSection("calendar")
        return
      }
      if (dayKey !== undefined) {
        router.navigate({
          pathname: "/(tabs)/calendar",
          params: { focusDate: dayKey },
        })
        return
      }
      router.navigate("/(tabs)/calendar")
    },

    openPersonalEventForm: (prefill?: PersonalEventPrefill) => {
      const params: Record<string, string> = {}
      if (prefill?.title !== undefined && prefill.title.trim().length > 0) {
        params.prefillTitle = prefill.title.trim()
      }
      if (prefill?.dayKey !== undefined) {
        params.prefillDay = prefill.dayKey
      }
      if (Object.keys(params).length > 0) {
        router.push({ pathname: "/personal-event-form", params })
        return
      }
      router.push("/personal-event-form")
    },
  }
}
