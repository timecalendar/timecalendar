import { Stack } from "expo-router"
import {
  type ComponentRef,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
  useLayoutEffect,
  useRef,
} from "react"
import { useTranslation } from "react-i18next"
import {
  Platform,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native"

import {
  type HeaderAction,
  headerMenuItem,
  type HeaderToolbarAction,
  PaneHeader,
  useHeaderActions,
} from "@/components/chrome"
import { useIsPane } from "@/design"
import type { CalendarPageTitleTarget } from "@/features/calendar/renderer"
import { type CalendarView } from "@/features/settings/prefs"
import { Spacing, useTheme } from "@/theme"

import {
  CalendarAndroidViewMenu,
  type CalendarRefreshMenuState,
  CalendarViewMenu,
  type CalendarZoomMenuState,
  useCalendarMenu,
} from "./calendar-view-menu"

export function CalendarScreenHeader({
  title,
  compactTitle,
  settledTitle,
  contextHeading,
  pageKey,
  titleTargetActive,
  onTitleTargetChange,
  view,
  onViewChange,
  onToday,
  onAdd,
  zoom,
  refresh,
  paneLeading,
  trailingActions,
}: {
  title: string
  compactTitle: string
  /** The settled page's month: what a screen reader hears, with its day. */
  settledTitle: string
  contextHeading: string
  pageKey: string
  titleTargetActive: boolean
  onTitleTargetChange: Dispatch<SetStateAction<CalendarPageTitleTarget | null>>
  view: CalendarView
  onViewChange: (view: CalendarView) => void
  onToday: (() => void) | undefined
  onAdd: () => void
  zoom: CalendarZoomMenuState | null
  refresh: CalendarRefreshMenuState
  paneLeading?: ReactNode
  trailingActions?: readonly HeaderToolbarAction[] | undefined
}) {
  const { t } = useTranslation()
  const theme = useTheme()
  const isPane = useIsPane()
  const todayToolbarActions: HeaderToolbarAction[] =
    onToday === undefined
      ? []
      : [
          {
            icon: { ios: "calendar", android: "today" },
            accessibilityLabel: t("calendar.todayLabel"),
            testID: "calendar-today",
            onPress: onToday,
          },
        ]
  const addAction: HeaderToolbarAction = {
    icon: { ios: "plus", android: "add" },
    accessibilityLabel: t("calendar.addLabel"),
    testID: "calendar-add",
    onPress: onAdd,
  }
  const today: HeaderAction[] = todayToolbarActions
  const headerActions = useHeaderActions({
    right: [
      ...today,
      {
        ...addAction,
        platform: "ios",
      },
    ],
  })
  const menu = useCalendarMenu({ view, onChange: onViewChange, zoom, refresh })
  const viewMenu =
    Platform.OS === "android" ? (
      <CalendarAndroidViewMenu
        view={view}
        onChange={onViewChange}
        zoom={zoom}
        refresh={refresh}
      />
    ) : (
      <CalendarViewMenu
        view={view}
        onChange={onViewChange}
        zoom={zoom}
        refresh={refresh}
      />
    )

  if (isPane) {
    const leading =
      paneLeading !== undefined ? (
        <View style={styles.paneLeading}>
          {paneLeading}
          {viewMenu}
        </View>
      ) : (
        viewMenu
      )
    return (
      <PaneHeader
        title={title}
        leading={leading}
        actions={[
          ...todayToolbarActions,
          addAction,
          ...(trailingActions ?? []),
        ]}
        testID="calendar-pane-header"
      />
    )
  }

  return (
    <Stack.Screen
      options={{
        // Agenda too: the compact month and the capped text size keep the
        // title clear of the view menu and the actions at large text sizes.
        // Only the timeline registers it as the page-title focus target.
        headerTitle: () => (
          <CalendarHeaderTitle
            title={title}
            compactTitle={compactTitle}
            settledTitle={settledTitle}
            contextHeading={contextHeading}
            pageKey={pageKey}
            active={view !== "agenda" && titleTargetActive}
            color={theme.text}
            onTitleTargetChange={onTitleTargetChange}
          />
        ),
        headerTitleAlign: "center",
        // iOS 26 draws the bar's own Liquid Glass scroll-edge material; an
        // opaque fill would flatten it. Android keeps the themed M3 top bar.
        ...(Platform.OS === "ios"
          ? {}
          : { headerStyle: { backgroundColor: theme.background } }),
        headerShadowVisible: false,
        // iOS: a native bar button with a UIKit UIMenu, never the SwiftUI
        // MenuView: hosted in the navigation bar, its item taps could be
        // dropped, which left the calendar stuck on the current view.
        ...(Platform.OS === "ios"
          ? {
              unstable_headerLeftItems: () => [
                headerMenuItem({
                  label: menu.labels[view],
                  // "Calendar view: Week": the bar item reads as what it
                  // switches, and stays distinct from the menu's own items.
                  accessibilityLabel: menu.menuLabel,
                  identifier: "calendar-view",
                  tintColor: theme.text,
                  actions: menu.actions,
                  onPressAction: menu.onPressAction,
                }),
              ],
            }
          : { headerLeft: () => viewMenu }),
        ...headerActions,
      }}
    />
  )
}

function CalendarHeaderTitle({
  title,
  compactTitle,
  settledTitle,
  contextHeading,
  pageKey,
  active,
  color,
  onTitleTargetChange,
}: {
  title: string
  compactTitle: string
  settledTitle: string
  contextHeading: string
  pageKey: string
  active: boolean
  color: string
  onTitleTargetChange: Dispatch<SetStateAction<CalendarPageTitleTarget | null>>
}) {
  const titleRef = useRef<ComponentRef<typeof Text>>(null)
  const { fontScale, width } = useWindowDimensions()
  // The full month name competes with the view menu and the header actions; a
  // narrow window (split screen, iPhone SE, compact Android) runs out of room
  // at a much smaller text size than a full-width phone.
  const compactFrom = width < 400 ? 1.5 : 2.5
  const visibleTitle = fontScale >= compactFrom ? compactTitle : title
  const label = `${settledTitle}, ${contextHeading}`
  useLayoutEffect(() => {
    const node = titleRef.current
    if (!active || node === null) return
    const target: CalendarPageTitleTarget = {
      node,
      label,
      contextHeading,
      pageKey,
    }
    onTitleTargetChange((current) =>
      current?.node === node &&
      current.label === label &&
      current.pageKey === pageKey
        ? current
        : target,
    )
    return () => {
      onTitleTargetChange((current) =>
        current?.node === node ? null : current,
      )
    }
  }, [active, contextHeading, label, onTitleTargetChange, pageKey])
  return (
    <Text
      ref={titleRef}
      testID="calendar-header-title"
      accessibilityRole="header"
      accessibilityLabel={active ? label : settledTitle}
      numberOfLines={1}
      maxFontSizeMultiplier={1.75}
      style={[styles.title, { color }]}
    >
      {visibleTitle}
    </Text>
  )
}

const styles = StyleSheet.create({
  title: {
    fontSize: Platform.OS === "ios" ? 17 : 20,
    fontWeight: "600",
    textAlign: "center",
  },
  paneLeading: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.one,
  },
})
