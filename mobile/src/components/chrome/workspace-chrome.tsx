import type { SFSymbol } from "expo-symbols"
import { Platform, Pressable, ScrollView, StyleSheet, View } from "react-native"

import { Icon, type MaterialGlyph } from "@/design/icon/icon"
import { Separator } from "@/design/list/separator"
import { ThemedText } from "@/design/text/themed-text"
import {
  IconSize,
  MinTouchTarget,
  Radii,
  Spacing,
  StateOpacity,
  useTheme,
  WorkspaceDimensions,
} from "@/theme"
import type { CompanionKind, WorkspaceSection } from "@/workspace"

export type WorkspaceNavDestination = {
  readonly id: WorkspaceSection
  readonly label: string
  readonly icon: { readonly ios: SFSymbol; readonly android: MaterialGlyph }
  readonly badge?: string | undefined
  readonly badgeAlert?: boolean | undefined
  readonly testID: string
}

export type WorkspaceCalendarToggle = {
  readonly id: string
  readonly name: string
  readonly visible: boolean
  readonly onToggle: () => void
}

export type WorkspaceUtilityAction = {
  readonly label: string
  readonly icon: { readonly ios: SFSymbol; readonly android: MaterialGlyph }
  readonly onPress: () => void
  readonly testID: string
}

export function WorkspaceSidebar({
  appTitle,
  width,
  destinations,
  activeSection,
  onSelectSection,
  calendarsTitle,
  calendars,
  searchAction,
  settingsDestination,
  collapseAction,
}: {
  appTitle: string
  width: number
  destinations: readonly WorkspaceNavDestination[]
  activeSection: WorkspaceSection
  onSelectSection: (section: WorkspaceSection) => void
  calendarsTitle: string
  calendars: readonly WorkspaceCalendarToggle[]
  searchAction: WorkspaceUtilityAction
  settingsDestination: WorkspaceNavDestination
  collapseAction: WorkspaceUtilityAction
}) {
  const theme = useTheme()

  return (
    <View
      testID="workspace-sidebar"
      style={[
        styles.sidebar,
        {
          width,
          backgroundColor: theme.calendarChrome,
          borderRightColor: theme.calendarGridLine,
        },
      ]}
    >
      <View style={styles.sidebarHeader}>
        <ThemedText
          type="headline"
          numberOfLines={1}
          style={styles.sidebarTitle}
        >
          {appTitle}
        </ThemedText>
        <Pressable
          testID={collapseAction.testID}
          accessibilityRole="button"
          accessibilityLabel={collapseAction.label}
          onPress={collapseAction.onPress}
          android_ripple={{ color: theme.ripple, foreground: true }}
          style={({ pressed }) => [
            styles.compactIconButton,
            { backgroundColor: theme.backgroundElement },
            pressed && Platform.OS === "ios" && styles.pressed,
          ]}
        >
          <Icon
            ios={collapseAction.icon.ios}
            android={collapseAction.icon.android}
            size={IconSize.medium}
            color={theme.textSecondary}
            scaling="fixed"
          />
        </Pressable>
      </View>

      <ScrollView
        style={styles.sidebarScroll}
        contentContainerStyle={styles.sidebarList}
      >
        {destinations.map((item) => {
          const active = item.id === activeSection
          return (
            <Pressable
              key={item.id}
              testID={item.testID}
              accessibilityRole="tab"
              accessibilityLabel={item.label}
              accessibilityState={{ selected: active }}
              onPress={() => onSelectSection(item.id)}
              android_ripple={{ color: theme.ripple, foreground: true }}
              style={({ pressed }) => [
                styles.sidebarRow,
                active && { backgroundColor: theme.primarySoft },
                pressed && Platform.OS === "ios" && styles.pressed,
              ]}
            >
              <Icon
                ios={item.icon.ios}
                android={item.icon.android}
                size={IconSize.medium}
                color={active ? theme.actionText : theme.textSecondary}
                scaling="fixed"
              />
              <ThemedText
                type="callout"
                numberOfLines={1}
                style={[
                  styles.sidebarRowLabel,
                  { color: active ? theme.actionText : theme.text },
                ]}
              >
                {item.label}
              </ThemedText>
              {item.badge !== undefined ? (
                <View
                  style={[
                    styles.badgePill,
                    {
                      backgroundColor:
                        item.badgeAlert === true
                          ? theme.primaryStrong
                          : theme.backgroundElement,
                    },
                  ]}
                >
                  <ThemedText
                    type="caption"
                    style={{
                      color:
                        item.badgeAlert === true
                          ? theme.onPrimary
                          : theme.textSecondary,
                    }}
                  >
                    {item.badge}
                  </ThemedText>
                </View>
              ) : null}
            </Pressable>
          )
        })}

        {calendars.length > 0 ? (
          <View style={styles.calendarsSection}>
            <ThemedText
              type="footnote"
              tone="secondary"
              style={styles.sectionCaption}
            >
              {calendarsTitle}
            </ThemedText>
            {calendars.map((calendar) => (
              <Pressable
                key={calendar.id}
                testID={`workspace-calendar-toggle-${calendar.id}`}
                accessibilityRole="switch"
                accessibilityLabel={calendar.name}
                accessibilityState={{ checked: calendar.visible }}
                onPress={calendar.onToggle}
                android_ripple={{ color: theme.ripple, foreground: true }}
                style={({ pressed }) => [
                  styles.sidebarRow,
                  pressed && Platform.OS === "ios" && styles.pressed,
                ]}
              >
                <Icon
                  ios={calendar.visible ? "checkmark.circle.fill" : "circle"}
                  android={
                    calendar.visible ? "check_circle" : "radio_button_unchecked"
                  }
                  size={IconSize.medium}
                  color={calendar.visible ? theme.primary : theme.textSecondary}
                  scaling="fixed"
                />
                <ThemedText
                  type="footnote"
                  numberOfLines={1}
                  style={[
                    styles.sidebarRowLabel,
                    {
                      color: calendar.visible
                        ? theme.text
                        : theme.textSecondary,
                    },
                  ]}
                >
                  {calendar.name}
                </ThemedText>
              </Pressable>
            ))}
          </View>
        ) : null}
      </ScrollView>

      <Separator color={theme.calendarGridLine} />
      <View style={styles.sidebarFooter}>
        <Pressable
          testID={searchAction.testID}
          accessibilityRole="button"
          accessibilityLabel={searchAction.label}
          onPress={searchAction.onPress}
          android_ripple={{ color: theme.ripple, foreground: true }}
          style={({ pressed }) => [
            styles.sidebarRow,
            pressed && Platform.OS === "ios" && styles.pressed,
          ]}
        >
          <Icon
            ios={searchAction.icon.ios}
            android={searchAction.icon.android}
            size={IconSize.medium}
            color={theme.textSecondary}
            scaling="fixed"
          />
          <ThemedText
            type="callout"
            numberOfLines={1}
            style={styles.sidebarRowLabel}
          >
            {searchAction.label}
          </ThemedText>
        </Pressable>
        <Pressable
          testID={settingsDestination.testID}
          accessibilityRole="tab"
          accessibilityLabel={settingsDestination.label}
          accessibilityState={{
            selected: activeSection === settingsDestination.id,
          }}
          onPress={() => onSelectSection(settingsDestination.id)}
          android_ripple={{ color: theme.ripple, foreground: true }}
          style={({ pressed }) => [
            styles.sidebarRow,
            activeSection === settingsDestination.id && {
              backgroundColor: theme.primarySoft,
            },
            pressed && Platform.OS === "ios" && styles.pressed,
          ]}
        >
          <Icon
            ios={settingsDestination.icon.ios}
            android={settingsDestination.icon.android}
            size={IconSize.medium}
            color={
              activeSection === settingsDestination.id
                ? theme.actionText
                : theme.textSecondary
            }
            scaling="fixed"
          />
          <ThemedText
            type="callout"
            numberOfLines={1}
            style={[
              styles.sidebarRowLabel,
              {
                color:
                  activeSection === settingsDestination.id
                    ? theme.actionText
                    : theme.text,
              },
            ]}
          >
            {settingsDestination.label}
          </ThemedText>
        </Pressable>
      </View>
    </View>
  )
}

export function WorkspaceNavigationRail({
  destinations,
  activeSection,
  onSelectSection,
  addAction,
  searchAction,
  settingsDestination,
}: {
  destinations: readonly WorkspaceNavDestination[]
  activeSection: WorkspaceSection
  onSelectSection: (section: WorkspaceSection) => void
  addAction: WorkspaceUtilityAction
  searchAction: WorkspaceUtilityAction
  settingsDestination: WorkspaceNavDestination
}) {
  const theme = useTheme()

  return (
    <View
      testID="workspace-nav-rail"
      style={[
        styles.rail,
        {
          width: WorkspaceDimensions.railWidth,
          backgroundColor: theme.calendarChrome,
          borderRightColor: theme.calendarGridLine,
        },
      ]}
    >
      <Pressable
        testID={addAction.testID}
        accessibilityRole="button"
        accessibilityLabel={addAction.label}
        onPress={addAction.onPress}
        android_ripple={{ color: theme.ripple, foreground: true }}
        style={({ pressed }) => [
          styles.railFab,
          { backgroundColor: theme.primaryStrong },
          pressed && Platform.OS === "ios" && styles.pressed,
        ]}
      >
        <Icon
          ios={addAction.icon.ios}
          android={addAction.icon.android}
          size={IconSize.large}
          color={theme.onPrimary}
          scaling="fixed"
        />
      </Pressable>

      <View style={styles.railItems}>
        {destinations.map((item) => {
          const active = item.id === activeSection
          return (
            <Pressable
              key={item.id}
              testID={item.testID}
              accessibilityRole="tab"
              accessibilityLabel={item.label}
              accessibilityState={{ selected: active }}
              onPress={() => onSelectSection(item.id)}
              android_ripple={{ color: theme.ripple, foreground: true }}
              style={styles.railItem}
            >
              <View
                style={[
                  styles.railPill,
                  active && { backgroundColor: theme.primarySoft },
                ]}
              >
                <Icon
                  ios={item.icon.ios}
                  android={item.icon.android}
                  size={IconSize.medium}
                  color={active ? theme.actionText : theme.textSecondary}
                  scaling="fixed"
                />
                {item.badgeAlert === true ? (
                  <View
                    style={[
                      styles.railBadgeDot,
                      { backgroundColor: theme.primary },
                    ]}
                  />
                ) : null}
              </View>
              <ThemedText
                type="caption"
                numberOfLines={1}
                style={{
                  color: active ? theme.actionText : theme.textSecondary,
                }}
              >
                {item.label}
              </ThemedText>
            </Pressable>
          )
        })}
      </View>

      <View style={styles.railFooter}>
        <Pressable
          testID={searchAction.testID}
          accessibilityRole="button"
          accessibilityLabel={searchAction.label}
          onPress={searchAction.onPress}
          android_ripple={{ color: theme.ripple, foreground: true }}
          style={styles.railItem}
        >
          <View style={styles.railPill}>
            <Icon
              ios={searchAction.icon.ios}
              android={searchAction.icon.android}
              size={IconSize.medium}
              color={theme.textSecondary}
              scaling="fixed"
            />
          </View>
        </Pressable>
        <Pressable
          testID={settingsDestination.testID}
          accessibilityRole="tab"
          accessibilityLabel={settingsDestination.label}
          accessibilityState={{
            selected: activeSection === settingsDestination.id,
          }}
          onPress={() => onSelectSection(settingsDestination.id)}
          android_ripple={{ color: theme.ripple, foreground: true }}
          style={styles.railItem}
        >
          <View
            style={[
              styles.railPill,
              activeSection === settingsDestination.id && {
                backgroundColor: theme.primarySoft,
              },
            ]}
          >
            <Icon
              ios={settingsDestination.icon.ios}
              android={settingsDestination.icon.android}
              size={IconSize.medium}
              color={
                activeSection === settingsDestination.id
                  ? theme.actionText
                  : theme.textSecondary
              }
              scaling="fixed"
            />
          </View>
        </Pressable>
      </View>
    </View>
  )
}

export function WorkspaceTopBar({
  destinations,
  activeSection,
  onSelectSection,
  searchAction,
  settingsDestination,
  paddingLeft = 0,
  paddingRight = 0,
}: {
  destinations: readonly WorkspaceNavDestination[]
  activeSection: WorkspaceSection
  onSelectSection: (section: WorkspaceSection) => void
  searchAction: WorkspaceUtilityAction
  settingsDestination: WorkspaceNavDestination
  paddingLeft?: number | undefined
  paddingRight?: number | undefined
}) {
  const theme = useTheme()

  return (
    <View
      testID="workspace-top-bar"
      style={{ backgroundColor: theme.calendarChrome }}
    >
      <View
        style={[
          styles.topBar,
          {
            paddingLeft: Spacing.three + paddingLeft,
            paddingRight: Spacing.three + paddingRight,
          },
        ]}
      >
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={[
            styles.topBarPills,
            { backgroundColor: theme.backgroundElement },
          ]}
        >
          {destinations.map((item) => {
            const active = item.id === activeSection
            return (
              <Pressable
                key={item.id}
                testID={item.testID}
                accessibilityRole="tab"
                accessibilityLabel={item.label}
                accessibilityState={{ selected: active }}
                onPress={() => onSelectSection(item.id)}
                android_ripple={{ color: theme.ripple, foreground: true }}
                style={({ pressed }) => [
                  styles.topBarPill,
                  active && { backgroundColor: theme.surfaceGrouped },
                  pressed && Platform.OS === "ios" && styles.pressed,
                ]}
              >
                <ThemedText
                  type="footnote"
                  numberOfLines={1}
                  style={{
                    color: active ? theme.actionText : theme.textSecondary,
                  }}
                >
                  {item.label}
                </ThemedText>
                {item.badge !== undefined ? (
                  <View
                    style={[
                      styles.miniBadge,
                      {
                        backgroundColor:
                          item.badgeAlert === true
                            ? theme.primaryStrong
                            : theme.primarySoft,
                      },
                    ]}
                  >
                    <ThemedText
                      type="caption"
                      style={{
                        color:
                          item.badgeAlert === true
                            ? theme.onPrimary
                            : theme.onPrimarySoft,
                      }}
                    >
                      {item.badge}
                    </ThemedText>
                  </View>
                ) : null}
              </Pressable>
            )
          })}
        </ScrollView>

        <View style={styles.topBarUtilities}>
          <Pressable
            testID={searchAction.testID}
            accessibilityRole="button"
            accessibilityLabel={searchAction.label}
            onPress={searchAction.onPress}
            android_ripple={{ color: theme.ripple, foreground: true }}
            style={({ pressed }) => [
              styles.compactIconButton,
              { backgroundColor: theme.backgroundElement },
              pressed && Platform.OS === "ios" && styles.pressed,
            ]}
          >
            <Icon
              ios={searchAction.icon.ios}
              android={searchAction.icon.android}
              size={IconSize.medium}
              color={theme.text}
              scaling="fixed"
            />
          </Pressable>
          <Pressable
            testID={settingsDestination.testID}
            accessibilityRole="tab"
            accessibilityLabel={settingsDestination.label}
            accessibilityState={{
              selected: activeSection === settingsDestination.id,
            }}
            onPress={() => onSelectSection(settingsDestination.id)}
            android_ripple={{ color: theme.ripple, foreground: true }}
            style={({ pressed }) => [
              styles.compactIconButton,
              {
                backgroundColor:
                  activeSection === settingsDestination.id
                    ? theme.primarySoft
                    : theme.backgroundElement,
              },
              pressed && Platform.OS === "ios" && styles.pressed,
            ]}
          >
            <Icon
              ios={settingsDestination.icon.ios}
              android={settingsDestination.icon.android}
              size={IconSize.medium}
              color={
                activeSection === settingsDestination.id
                  ? theme.actionText
                  : theme.text
              }
              scaling="fixed"
            />
          </Pressable>
        </View>
      </View>
      <Separator color={theme.calendarGridLine} />
    </View>
  )
}

export type CompanionTabItem = {
  readonly id: Exclude<CompanionKind, "none">
  readonly label: string
  readonly testID: string
}

export function WorkspaceCompanionBar({
  tabs,
  active,
  onSelect,
  onClose,
  closeLabel,
}: {
  tabs: readonly CompanionTabItem[]
  active: Exclude<CompanionKind, "none">
  onSelect: (kind: Exclude<CompanionKind, "none">) => void
  onClose: () => void
  closeLabel: string
}) {
  const theme = useTheme()

  return (
    <View
      testID="workspace-companion-bar"
      style={{ backgroundColor: theme.calendarChrome }}
    >
      <View style={styles.companionBar}>
        <View
          style={[
            styles.companionSegments,
            { backgroundColor: theme.backgroundElement },
          ]}
        >
          {tabs.map((tab) => {
            const selected = tab.id === active
            return (
              <Pressable
                key={tab.id}
                testID={tab.testID}
                accessibilityRole="tab"
                accessibilityLabel={tab.label}
                accessibilityState={{ selected }}
                onPress={() => onSelect(tab.id)}
                android_ripple={{ color: theme.ripple, foreground: true }}
                style={({ pressed }) => [
                  styles.companionSegment,
                  selected && { backgroundColor: theme.surfaceGrouped },
                  pressed && Platform.OS === "ios" && styles.pressed,
                ]}
              >
                <ThemedText
                  type="footnote"
                  numberOfLines={1}
                  style={{
                    color: selected ? theme.text : theme.textSecondary,
                  }}
                >
                  {tab.label}
                </ThemedText>
              </Pressable>
            )
          })}
        </View>
        <Pressable
          testID="workspace-companion-close"
          accessibilityRole="button"
          accessibilityLabel={closeLabel}
          onPress={onClose}
          android_ripple={{ color: theme.ripple, foreground: true }}
          style={({ pressed }) => [
            styles.compactIconButton,
            { backgroundColor: theme.backgroundElement },
            pressed && Platform.OS === "ios" && styles.pressed,
          ]}
        >
          <Icon
            ios="xmark"
            android="close"
            size={IconSize.small + Spacing.half}
            color={theme.textSecondary}
            scaling="fixed"
          />
        </Pressable>
      </View>
      <Separator color={theme.calendarGridLine} />
    </View>
  )
}

export function WorkspaceSidebarToggle({
  label,
  onPress,
}: {
  label: string
  onPress: () => void
}) {
  const theme = useTheme()
  return (
    <Pressable
      testID="workspace-sidebar-open"
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      android_ripple={{ color: theme.ripple, foreground: true }}
      style={({ pressed }) => [
        styles.compactIconButton,
        { backgroundColor: theme.backgroundElement },
        pressed && Platform.OS === "ios" && styles.pressed,
      ]}
    >
      <Icon
        ios="sidebar.left"
        android="today"
        size={IconSize.medium}
        color={theme.text}
        scaling="fixed"
      />
    </Pressable>
  )
}

const COMPACT_BUTTON_SIZE = 34
const RAIL_FAB_SIZE = 44
const RAIL_PILL_WIDTH = 48
const RAIL_PILL_HEIGHT = 30
const RAIL_BADGE_DOT_SIZE = 8

const styles = StyleSheet.create({
  sidebar: {
    borderRightWidth: StyleSheet.hairlineWidth,
    flexDirection: "column",
  },
  sidebarHeader: {
    minHeight: MinTouchTarget + Spacing.one,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.one,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: Spacing.two,
  },
  sidebarTitle: {
    flex: 1,
  },
  sidebarScroll: {
    flex: 1,
  },
  sidebarList: {
    paddingHorizontal: Spacing.two,
    paddingVertical: Spacing.one,
    gap: Spacing.half,
  },
  sidebarRow: {
    minHeight: MinTouchTarget,
    paddingHorizontal: Spacing.two + Spacing.half,
    borderRadius: Radii.medium,
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.two,
    overflow: "hidden",
  },
  sidebarRowLabel: {
    flex: 1,
  },
  badgePill: {
    paddingHorizontal: Spacing.one + Spacing.half,
    paddingVertical: Spacing.half / 2,
    borderRadius: Radii.pill,
  },
  calendarsSection: {
    marginTop: Spacing.three,
    gap: Spacing.half,
  },
  sectionCaption: {
    paddingHorizontal: Spacing.two + Spacing.half,
    paddingBottom: Spacing.half,
  },
  sidebarFooter: {
    paddingHorizontal: Spacing.two,
    paddingVertical: Spacing.two,
    gap: Spacing.half,
  },
  compactIconButton: {
    width: COMPACT_BUTTON_SIZE,
    height: COMPACT_BUTTON_SIZE,
    borderRadius: Radii.pill,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  rail: {
    borderRightWidth: StyleSheet.hairlineWidth,
    alignItems: "center",
    paddingVertical: Spacing.three,
    gap: Spacing.three,
  },
  railFab: {
    width: RAIL_FAB_SIZE,
    height: RAIL_FAB_SIZE,
    borderRadius: Radii.large,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  railItems: {
    flex: 1,
    width: "100%",
    alignItems: "center",
    gap: Spacing.two,
  },
  railFooter: {
    width: "100%",
    alignItems: "center",
    gap: Spacing.one,
  },
  railItem: {
    minWidth: MinTouchTarget,
    minHeight: MinTouchTarget,
    alignItems: "center",
    justifyContent: "center",
    gap: Spacing.half,
  },
  railPill: {
    width: RAIL_PILL_WIDTH,
    height: RAIL_PILL_HEIGHT,
    borderRadius: Radii.pill,
    alignItems: "center",
    justifyContent: "center",
    position: "relative",
  },
  railBadgeDot: {
    position: "absolute",
    top: Spacing.half,
    right: Spacing.two,
    width: RAIL_BADGE_DOT_SIZE,
    height: RAIL_BADGE_DOT_SIZE,
    borderRadius: Radii.pill,
  },
  topBar: {
    minHeight: MinTouchTarget + Spacing.one,
    paddingVertical: Spacing.one,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: Spacing.two,
  },
  topBarPills: {
    flexDirection: "row",
    alignItems: "center",
    padding: Spacing.half,
    borderRadius: Radii.pill,
    gap: Spacing.half,
  },
  topBarPill: {
    minHeight: COMPACT_BUTTON_SIZE,
    paddingHorizontal: Spacing.two + Spacing.half,
    borderRadius: Radii.pill,
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.one,
    overflow: "hidden",
  },
  miniBadge: {
    paddingHorizontal: Spacing.one,
    borderRadius: Radii.pill,
  },
  topBarUtilities: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.one + Spacing.half,
  },
  companionBar: {
    minHeight: MinTouchTarget + Spacing.one,
    paddingHorizontal: Spacing.two,
    paddingVertical: Spacing.one,
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.two,
  },
  companionSegments: {
    flex: 1,
    flexDirection: "row",
    padding: Spacing.half,
    borderRadius: Radii.medium,
    gap: Spacing.half,
  },
  companionSegment: {
    flex: 1,
    minHeight: COMPACT_BUTTON_SIZE - Spacing.half,
    borderRadius: Radii.small + Spacing.half / 2,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: Spacing.one,
    overflow: "hidden",
  },
  pressed: {
    opacity: StateOpacity.pressed,
  },
})
