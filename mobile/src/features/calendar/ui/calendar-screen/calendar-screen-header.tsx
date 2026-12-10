import { Stack } from "expo-router"
import {
  type ComponentRef,
  type Dispatch,
  type SetStateAction,
  useLayoutEffect,
  useRef,
} from "react"
import { useTranslation } from "react-i18next"
import { Platform, StyleSheet, Text, useWindowDimensions } from "react-native"

import { type HeaderAction, useHeaderActions } from "@/components/chrome"
import type { CalendarPageTitleTarget } from "@/features/calendar/renderer"
import { type CalendarView } from "@/features/settings/prefs"
import { useTheme } from "@/theme"

import {
  CalendarAndroidViewMenu,
  type CalendarRefreshMenuState,
  CalendarViewMenu,
  type CalendarZoomMenuState,
} from "./calendar-view-menu"

export function CalendarScreenHeader({
  title,
  compactTitle,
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
}: {
  title: string
  compactTitle: string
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
}) {
  const { t } = useTranslation()
  const theme = useTheme()
  const today: HeaderAction[] =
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
  const headerActions = useHeaderActions({
    right: [
      ...today,
      {
        icon: { ios: "plus", android: "add" },
        accessibilityLabel: t("calendar.addLabel"),
        testID: "calendar-add",
        platform: "ios",
        onPress: onAdd,
      },
    ],
  })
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
        headerLeft: () =>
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
          ),
        ...headerActions,
      }}
    />
  )
}

function CalendarHeaderTitle({
  title,
  compactTitle,
  contextHeading,
  pageKey,
  active,
  color,
  onTitleTargetChange,
}: {
  title: string
  compactTitle: string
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
  const label = `${title}, ${contextHeading}`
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
      accessibilityLabel={active ? label : title}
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
})
