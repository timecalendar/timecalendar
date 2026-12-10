import { useRef } from "react"
import { useTranslation } from "react-i18next"
import { Platform, Pressable, StyleSheet, View } from "react-native"

import { type MenuComponentRef, MenuView } from "@/components/chrome"
import { haptics, Icon, ThemedText } from "@/design"
import { type CalendarView } from "@/features/settings/prefs"
import { Radii, Spacing, useTheme } from "@/theme"

import {
  calendarMenuActions,
  type CalendarRefreshMenuState,
  type CalendarZoomMenuState,
} from "./calendar-view-menu-actions"

export type {
  CalendarRefreshMenuState,
  CalendarZoomMenuState,
} from "./calendar-view-menu-actions"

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
  const menuRef = useRef<MenuComponentRef>(null)
  const ios = Platform.OS === "ios"
  const labels: Record<CalendarView, string> = {
    day: t("calendar.view.day"),
    week: t("calendar.view.week"),
    agenda: t("calendar.view.agenda"),
  }
  const actions = calendarMenuActions({ view, labels, zoom, refresh, t })

  const onPressAction = (action: string) => {
    if (action === "zoom-in") zoom?.onZoomIn()
    else if (action === "zoom-out") zoom?.onZoomOut()
    else if (action === "zoom-reset") zoom?.onResetZoom()
    else if (action === "refresh") {
      if (!refresh.isSyncing) refresh.onRefresh()
    } else if (action === "day" || action === "week" || action === "agenda") {
      if (action !== view) haptics.selection()
      onChange(action)
    }
  }

  // A bar-button label, not a filled pill: on iOS 26 the system wraps the
  // header item in its own Liquid Glass capsule; on Android it reads as an M3
  // top-app-bar text button with a dropdown arrow.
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
        accessibilityHint={t("calendar.view.menuLabel", {
          view: labels[view],
        })}
        accessibilityActions={[{ name: "activate" }]}
        onPress={() => menuRef.current?.show()}
        onAccessibilityAction={({ nativeEvent }) => {
          if (nativeEvent.actionName === "activate") menuRef.current?.show()
        }}
        android_ripple={
          ios ? undefined : { color: theme.ripple, borderless: false }
        }
        style={[
          styles.target,
          ios ? styles.iosTarget : styles.androidTarget,
          { minHeight: minimumTarget },
        ]}
      >
        <View style={styles.label}>
          <ThemedText
            type={ios ? "headline" : "label"}
            numberOfLines={1}
            maxFontSizeMultiplier={1.3}
          >
            {labels[view]}
          </ThemedText>
          <Icon
            testID="calendar-view-chevron"
            ios="chevron.down"
            android="arrow_drop_down"
            size={ios ? 12 : 24}
            iosWeight="semibold"
            color={theme.text}
            scaling="fixed"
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
  label: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.one,
  },
  iosTarget: { paddingHorizontal: Spacing.twoHalf },
  androidTarget: {
    paddingStart: Spacing.twoHalf,
    paddingEnd: Spacing.one,
    borderRadius: Radii.pill,
    overflow: "hidden",
  },
})
