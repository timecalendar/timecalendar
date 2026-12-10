import { useRef } from "react"
import { useTranslation } from "react-i18next"
import { Pressable, StyleSheet, useWindowDimensions, View } from "react-native"

import { type MenuComponentRef, MenuView } from "@/components/chrome"
import { ThemedText } from "@/design"
import { type CalendarView } from "@/features/settings/prefs"
import { Radii, Spacing, useTheme } from "@/theme"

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

type CalendarPlatformMenuProps = {
  view: CalendarView
  onChange: (view: CalendarView) => void
  zoom: CalendarZoomMenuState | null
  refresh: CalendarRefreshMenuState
  minimumTarget: 44 | 48
}

function CalendarPlatformMenu({
  view,
  onChange,
  zoom,
  refresh,
  minimumTarget,
}: CalendarPlatformMenuProps) {
  const { t } = useTranslation()
  const theme = useTheme()
  const { fontScale } = useWindowDimensions()
  const menuRef = useRef<MenuComponentRef>(null)
  const labels: Record<CalendarView, string> = {
    day: t("calendar.view.day"),
    week: t("calendar.view.week"),
    agenda: t("calendar.view.agenda"),
  }
  const actions = [
    ...(Object.keys(labels) as CalendarView[]).map((value) => ({
      id: value,
      title: labels[value],
      state: value === view ? ("on" as const) : ("off" as const),
    })),
    ...(zoom
      ? [
          {
            id: "zoom-in",
            title: t(
              zoom.canZoomIn ? "calendar.zoom.in" : "calendar.zoom.inLimit",
            ),
            attributes: { disabled: !zoom.canZoomIn },
          },
          {
            id: "zoom-out",
            title: t(
              zoom.canZoomOut ? "calendar.zoom.out" : "calendar.zoom.outLimit",
            ),
            attributes: { disabled: !zoom.canZoomOut },
          },
          {
            id: "zoom-reset",
            title: t(
              zoom.canResetZoom
                ? "calendar.zoom.reset"
                : "calendar.zoom.resetDefault",
            ),
            attributes: { disabled: !zoom.canResetZoom },
          },
        ]
      : []),
    {
      id: "refresh",
      title: t(
        refresh.isSyncing
          ? "calendar.sync.refreshingLabel"
          : "calendar.sync.refreshLabel",
      ),
      attributes: { disabled: refresh.isSyncing },
    },
  ]

  const onPressAction = (action: string) => {
    if (action === "zoom-in") zoom?.onZoomIn()
    else if (action === "zoom-out") zoom?.onZoomOut()
    else if (action === "zoom-reset") zoom?.onResetZoom()
    else if (action === "refresh") {
      if (!refresh.isSyncing) refresh.onRefresh()
    } else onChange(action as CalendarView)
  }

  return (
    <MenuView
      ref={menuRef}
      actions={actions}
      onPressAction={({ nativeEvent }) => onPressAction(nativeEvent.event)}
    >
      <Pressable
        testID="calendar-view"
        accessibilityRole="button"
        accessibilityLabel={labels[view]}
        accessibilityActions={[{ name: "activate" }]}
        onPress={() => menuRef.current?.show()}
        onAccessibilityAction={({ nativeEvent }) => {
          if (nativeEvent.actionName === "activate") menuRef.current?.show()
        }}
        style={[styles.target, { minHeight: minimumTarget }]}
      >
        <View
          style={[
            styles.pill,
            fontScale >= 2.5 && styles.largeTextPill,
            { backgroundColor: theme.backgroundElement },
          ]}
        >
          <ThemedText
            type="smallBold"
            numberOfLines={1}
            maxFontSizeMultiplier={1.3}
          >
            {labels[view]}
          </ThemedText>
          <View
            testID="calendar-view-chevron"
            style={[styles.chevron, { borderColor: theme.text }]}
          />
        </View>
      </Pressable>
    </MenuView>
  )
}

export function CalendarViewMenu(
  props: Omit<CalendarPlatformMenuProps, "minimumTarget">,
) {
  return <CalendarPlatformMenu {...props} minimumTarget={44} />
}

export function CalendarAndroidViewMenu(
  props: Omit<CalendarPlatformMenuProps, "minimumTarget">,
) {
  return <CalendarPlatformMenu {...props} minimumTarget={48} />
}

const styles = StyleSheet.create({
  target: { justifyContent: "center" },
  pill: {
    minHeight: 36,
    minWidth: 88,
    paddingHorizontal: 12,
    borderRadius: Radii.pill,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: Spacing.one,
  },
  largeTextPill: { paddingHorizontal: 6 },
  chevron: {
    width: 8,
    height: 8,
    borderRightWidth: 2,
    borderBottomWidth: 2,
    transform: [{ rotate: "45deg" }, { translateY: -2 }],
  },
})
