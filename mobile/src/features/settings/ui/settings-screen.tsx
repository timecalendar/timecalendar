import { useTranslation } from "react-i18next"
import { StyleSheet, View } from "react-native"

import {
  NativeList,
  NativeListRow,
  NativeListSection,
  NativeListSwitchRow,
  PaneHeader,
} from "@/components/chrome"
import { usePaneContext } from "@/design"
import { AccountRow, useIsAccountOffered } from "@/features/account"
import { formatUnreadBadge, useActivityState } from "@/features/activity"
import {
  useUserCalendars,
  useUserCalendarsLoaded,
} from "@/features/calendar-sources"
import { isDeveloperSurfaceEnabled } from "@/features/developer"
import { deriveCalendarSummary } from "@/features/settings/data"
import { useShowWeekendsPreference } from "@/features/settings/prefs"
import { WatchHelpSection } from "@/features/watch"
import { useWorkspaceNavigation } from "@/workspace"

// iOS tiles carry semantic Settings-style tones (decision 4B); Android ignores
// them and keeps unboxed Material 3 symbols.
const calendarsIcon = {
  ios: "calendar",
  android: "calendar_month",
  tone: "brand",
} as const

const destinations = [
  {
    section: "events" as const,
    href: "/activity" as const,
    label: "settingsHub.activity.label" as const,
    hint: "settingsHub.activity.hint" as const,
    testID: "settings-activity",
    icon: { ios: "clock.arrow.circlepath", android: "history", tone: "indigo" },
    unreadBadge: true,
  },
  {
    section: "events" as const,
    href: "/tasks" as const,
    label: "settingsHub.tasks.label" as const,
    hint: "settingsHub.tasks.hint" as const,
    testID: "settings-tasks",
    icon: { ios: "checklist", android: "check_circle", tone: "orange" },
  },
  {
    section: "events" as const,
    href: "/personal-events" as const,
    label: "settingsHub.personalEvents.label" as const,
    hint: "settingsHub.personalEvents.hint" as const,
    testID: "settings-personal-events",
    icon: { ios: "calendar.badge.plus", android: "event_note", tone: "teal" },
  },
  {
    section: "events" as const,
    href: "/subjects" as const,
    label: "settingsHub.subjects.label" as const,
    hint: "settingsHub.subjects.hint" as const,
    testID: "settings-subjects",
    icon: { ios: "book.closed", android: "palette", tone: "orange" },
  },
  {
    section: "events" as const,
    href: "/hidden-events" as const,
    label: "settingsHub.hiddenEvents.label" as const,
    hint: "settingsHub.hiddenEvents.hint" as const,
    testID: "settings-hidden-events",
    icon: { ios: "eye.slash", android: "visibility_off", tone: "gray" },
  },
  {
    section: "preferences" as const,
    href: "/appearance-settings" as const,
    label: "settingsHub.appearance.label" as const,
    hint: "settingsHub.appearance.hint" as const,
    testID: "settings-appearance",
    icon: { ios: "paintpalette", android: "palette", tone: "purple" },
  },
  {
    section: "preferences" as const,
    href: "/timezone-settings" as const,
    label: "settingsHub.timezone.label" as const,
    hint: "settingsHub.timezone.hint" as const,
    testID: "settings-timezone",
    icon: { ios: "globe", android: "public", tone: "blue" },
  },
  {
    section: "preferences" as const,
    href: "/notification-settings" as const,
    label: "settingsHub.notifications.label" as const,
    hint: "settingsHub.notifications.hint" as const,
    testID: "settings-notifications",
    icon: { ios: "bell", android: "notifications", tone: "red" },
  },
  {
    section: "appSupport" as const,
    href: "/about" as const,
    label: "settingsHub.about.label" as const,
    hint: "settingsHub.about.hint" as const,
    testID: "settings-about",
    icon: { ios: "info.circle", android: "info", tone: "gray" },
  },
  {
    section: "appSupport" as const,
    href: "/feedback" as const,
    label: "settingsHub.feedback.label" as const,
    hint: "settingsHub.feedback.hint" as const,
    testID: "settings-feedback",
    icon: {
      ios: "bubble.left.and.text.bubble.right",
      android: "feedback",
      tone: "green",
    },
  },
] as const

const sections = ["events", "preferences", "appSupport"] as const

export function SettingsView({
  onClose,
}: {
  onClose?: (() => void) | undefined
}) {
  const { t } = useTranslation()
  const pane = usePaneContext()
  const isPane = pane.presentation === "pane"
  const workspaceNav = useWorkspaceNavigation()
  const calendars = useUserCalendars()
  const loaded = useUserCalendarsLoaded()
  const { unreadCount } = useActivityState()
  const isAccountOffered = useIsAccountOffered() === true
  const { showWeekends, setShowWeekends } = useShowWeekendsPreference()
  const summary = deriveCalendarSummary(calendars, loaded)
  const showDeveloperTools = isDeveloperSurfaceEnabled()
  const summaryValue =
    summary.state === "loaded" && summary.calendarCount === 0
      ? t("settingsHub.summary.empty")
      : summary.state === "loaded"
        ? t("settingsHub.summary.calendars", { count: summary.calendarCount })
        : undefined

  const list = (
    <NativeList>
      <NativeListSection
        title={t("settingsHub.summary.title")}
        testID="settings-calendar-summary-section"
      >
        {summary.state === "loading" ? (
          <NativeListRow
            kind="value"
            label={t("settingsHub.summary.title")}
            icon={calendarsIcon}
            testID="settings-calendar-summary-loading"
          />
        ) : (
          <NativeListRow
            kind="navigation"
            href="/user-calendars"
            label={t("settingsHub.summary.manage")}
            icon={calendarsIcon}
            value={summaryValue}
            hint={t("settingsHub.summary.hint")}
            testID="settings-calendar-summary"
          />
        )}
        <NativeListSwitchRow
          label={t("settingsHub.summary.showWeekends")}
          icon={{
            ios: "calendar.day.timeline.leading",
            android: "view_week",
            tone: "orange",
          }}
          value={showWeekends}
          onValueChange={setShowWeekends}
          testID="settings-show-weekends-row"
          switchTestID="settings-show-weekends-switch"
        />
        {isAccountOffered ? <AccountRow /> : null}
      </NativeListSection>
      {sections.map((section) => (
        <NativeListSection
          key={section}
          title={t(`settingsHub.section.${section}`)}
          testID={`settings-section-${section}`}
        >
          {destinations.flatMap((destination) => {
            if (destination.section !== section) return []
            const hasUnreadBadge = "unreadBadge" in destination
            const paneAction = isPane
              ? destination.href === "/activity"
                ? () => workspaceNav.openActivity()
                : destination.href === "/tasks"
                  ? () => workspaceNav.openTasks()
                  : destination.href === "/subjects"
                    ? () => workspaceNav.openSubjects()
                    : undefined
              : undefined
            if (paneAction !== undefined) {
              return [
                <NativeListRow
                  key={destination.href}
                  kind="action"
                  onPress={paneAction}
                  label={t(destination.label)}
                  icon={destination.icon}
                  hint={t(destination.hint)}
                  badge={
                    hasUnreadBadge
                      ? (formatUnreadBadge(unreadCount) ?? undefined)
                      : undefined
                  }
                  testID={destination.testID}
                />,
              ]
            }
            return [
              <NativeListRow
                key={destination.href}
                kind="navigation"
                href={destination.href}
                label={t(destination.label)}
                icon={destination.icon}
                hint={t(destination.hint)}
                badge={
                  hasUnreadBadge
                    ? (formatUnreadBadge(unreadCount) ?? undefined)
                    : undefined
                }
                testID={destination.testID}
              />,
            ]
          })}
        </NativeListSection>
      ))}
      <WatchHelpSection />
      {showDeveloperTools ? (
        <NativeListSection
          title={t("settingsHub.section.developer")}
          testID="settings-section-developer"
        >
          <NativeListRow
            kind="navigation"
            href="/developer"
            label={t("settingsHub.developer.label")}
            icon={{ ios: "hammer", android: "developer_mode", tone: "gray" }}
            hint={t("settingsHub.developer.hint")}
            testID="settings-developer"
          />
        </NativeListSection>
      ) : null}
    </NativeList>
  )

  if (pane.presentation === "pane") {
    return (
      <View style={styles.paneContainer}>
        <PaneHeader
          title={t("settingsHub.title")}
          onClose={onClose ?? pane.onClose}
          closeAccessibilityLabel={t("workspace.companion.close")}
          testID="settings-pane-header"
        />
        {list}
      </View>
    )
  }

  return list
}

export function SettingsScreen() {
  return <SettingsView />
}

const styles = StyleSheet.create({
  paneContainer: {
    flex: 1,
  },
})
