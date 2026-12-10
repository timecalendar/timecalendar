import type { SFSymbol } from "expo-symbols"
import type { TFunction } from "i18next"

import type { MenuAction } from "@/components/chrome"
import type { CalendarView } from "@/features/settings/prefs"

export type CalendarZoomMenuState = {
  canZoomIn: boolean
  canZoomOut: boolean
  canResetZoom: boolean
  onZoomIn: () => void
  onZoomOut: () => void
  onResetZoom: () => void
}

/** The menu's Refresh command: the one sync entry point in Day and Week. */
export type CalendarRefreshMenuState = {
  isSyncing: boolean
  onRefresh: () => void
}

const viewSymbols: Record<CalendarView, SFSymbol> = {
  day: "calendar.day.timeline.left",
  week: "calendar",
  agenda: "list.bullet",
}

/**
 * The view switcher's native menu, grouped like Calendar.app: the view modes
 * (checked), then zoom, then Refresh — inline sections the system separates.
 */
export function calendarMenuActions({
  view,
  labels,
  zoom,
  refresh,
  t,
}: {
  view: CalendarView
  labels: Record<CalendarView, string>
  zoom: CalendarZoomMenuState | null
  refresh: CalendarRefreshMenuState
  t: TFunction
}): MenuAction[] {
  const views: MenuAction = {
    id: "section-view",
    title: "",
    displayInline: true,
    subactions: (Object.keys(labels) as CalendarView[]).map((value) => ({
      id: value,
      title: labels[value],
      image: viewSymbols[value],
      state: value === view ? "on" : "off",
    })),
  }
  const zoomSection: MenuAction[] = zoom
    ? [
        {
          id: "section-zoom",
          title: "",
          displayInline: true,
          subactions: [
            {
              id: "zoom-in",
              title: t(
                zoom.canZoomIn ? "calendar.zoom.in" : "calendar.zoom.inLimit",
              ),
              image: "plus.magnifyingglass",
              attributes: { disabled: !zoom.canZoomIn },
            },
            {
              id: "zoom-out",
              title: t(
                zoom.canZoomOut
                  ? "calendar.zoom.out"
                  : "calendar.zoom.outLimit",
              ),
              image: "minus.magnifyingglass",
              attributes: { disabled: !zoom.canZoomOut },
            },
            {
              id: "zoom-reset",
              title: t(
                zoom.canResetZoom
                  ? "calendar.zoom.reset"
                  : "calendar.zoom.resetDefault",
              ),
              image: "arrow.uturn.backward",
              attributes: { disabled: !zoom.canResetZoom },
            },
          ],
        },
      ]
    : []
  const refreshSection: MenuAction = {
    id: "section-refresh",
    title: "",
    displayInline: true,
    subactions: [
      {
        id: "refresh",
        title: t(
          refresh.isSyncing
            ? "calendar.sync.refreshingLabel"
            : "calendar.sync.refreshLabel",
        ),
        image: "arrow.clockwise",
        attributes: { disabled: refresh.isSyncing },
      },
    ],
  }
  return [views, ...zoomSection, refreshSection]
}
