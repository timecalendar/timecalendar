import { useTranslation } from "react-i18next"
import { StyleSheet, View } from "react-native"
import { SafeAreaView } from "react-native-safe-area-context"

import AppTabs from "@/components/app-tabs"
import {
  type CompanionTabItem,
  type HeaderToolbarAction,
  type WorkspaceCalendarToggle,
  WorkspaceCompanionBar,
  type WorkspaceNavDestination,
  WorkspaceNavigationRail,
  WorkspaceSidebar,
  WorkspaceSidebarToggle,
  WorkspaceTopBar,
  type WorkspaceUtilityAction,
} from "@/components/chrome"
import { PaneProvider } from "@/design"
import {
  ActivityView,
  formatUnreadBadge,
  useActivityState,
} from "@/features/activity"
import { CalendarView, EventDetailsView } from "@/features/calendar"
import {
  effectiveCalendarName,
  useUserCalendarActions,
  useUserCalendars,
} from "@/features/calendar-sources"
import { HomeView } from "@/features/home"
import { SearchView } from "@/features/search"
import { SettingsView } from "@/features/settings"
import { SubjectsView } from "@/features/subject-customization"
import { TasksHubView, useTasksHub } from "@/features/tasks-hub"
import { useTheme } from "@/theme"
import {
  type CompanionKind,
  useWorkspaceActions,
  useWorkspaceLayout,
  useWorkspaceNavigation,
  useWorkspaceState,
  WorkspaceKeyboardShortcuts,
  type WorkspaceSection,
} from "@/workspace"

/**
 * Adaptive top-level workspace shell mounted under `(tabs)/_layout.tsx`.
 *
 * - Compact width (< 600 pt: phones, iPhone Duo Outer, Android Fold cover,
 *   iPad 1/3 Split View / Slide Over): renders the exact native `<AppTabs />`
 *   3-tab bar with zero overhead.
 * - Medium / Expanded width (iPad Mini, iPad Air/Pro, iPhone Duo Inner,
 *   Galaxy Z Fold / Tab, Apple Silicon Mac): promotes Tasks & Exams, Activity,
 *   and Subjects to first-class navigation and composes the exact same feature
 *   views inside a Main Pane + single swappable Companion Slot, aligned to the
 *   native hinge when present.
 */
export function AdaptiveWorkspaceShell() {
  const layout = useWorkspaceLayout()

  if (!layout.usesSplitView) {
    return <AppTabs />
  }

  return <ExpandedWorkspaceShell />
}

type OpenCompanion = Exclude<CompanionKind, "none">

function openCompanionOf(companion: CompanionKind): OpenCompanion | null {
  return companion === "none" ? null : companion
}

function tasksBadgeOf(count: number): string | undefined {
  return count > 0 ? String(Math.min(count, 99)) : undefined
}

function SectionView({
  section,
  calendarActions,
}: {
  section: WorkspaceSection
  calendarActions: readonly HeaderToolbarAction[]
}) {
  switch (section) {
    case "home":
      return <HomeView />
    case "calendar":
      return <CalendarView paneTrailingActions={calendarActions} />
    case "tasks":
      return <TasksHubView />
    case "activity":
      return <ActivityView />
    case "subjects":
      return <SubjectsView />
    case "settings":
      return <SettingsView />
  }
}

function CompanionView({ companion }: { companion: OpenCompanion }) {
  const { selectedEventUid, selectedEventDay } = useWorkspaceState()
  switch (companion) {
    case "inspector":
      return (
        <EventDetailsView
          uid={selectedEventUid ?? undefined}
          day={selectedEventDay}
        />
      )
    case "tasks":
      return <TasksHubView />
    case "activity":
      return <ActivityView />
    case "search":
      return <SearchView />
  }
}

function ExpandedWorkspaceShell() {
  const { t } = useTranslation()
  const theme = useTheme()
  const layout = useWorkspaceLayout()
  const state = useWorkspaceState()
  const actions = useWorkspaceActions()
  const workspaceNav = useWorkspaceNavigation()
  const { unreadCount } = useActivityState()
  const tasksHub = useTasksHub()
  const calendars = useUserCalendars()
  const calendarActions = useUserCalendarActions()

  const unreadBadge = formatUnreadBadge(unreadCount) ?? undefined
  const openTasksCount = tasksHub.summary.open + tasksHub.exams.length

  const destinations: WorkspaceNavDestination[] = [
    {
      id: "home",
      label: t("workspace.nav.home"),
      icon: { ios: "house", android: "today" },
      testID: "workspace-nav-home",
    },
    {
      id: "calendar",
      label: t("workspace.nav.calendar"),
      icon: { ios: "calendar", android: "calendar_month" },
      testID: "workspace-nav-calendar",
    },
    {
      id: "tasks",
      label: t("workspace.nav.tasks"),
      icon: { ios: "checklist", android: "checklist" },
      badge: tasksBadgeOf(openTasksCount),
      testID: "workspace-nav-tasks",
    },
    {
      id: "activity",
      label: t("workspace.nav.activity"),
      icon: { ios: "clock.arrow.circlepath", android: "history" },
      badge: unreadBadge,
      badgeAlert: unreadCount > 0,
      testID: "workspace-nav-activity",
    },
    {
      id: "subjects",
      label: t("workspace.nav.subjects"),
      icon: { ios: "book.closed", android: "palette" },
      testID: "workspace-nav-subjects",
    },
  ]

  const settingsDestination: WorkspaceNavDestination = {
    id: "settings",
    label: t("workspace.nav.settings"),
    icon: { ios: "gearshape", android: "more_horiz" },
    testID: "workspace-nav-settings",
  }

  const searchAction: WorkspaceUtilityAction = {
    label: t("workspace.nav.search"),
    icon: { ios: "magnifyingglass", android: "search" },
    onPress: () => actions.toggleCompanion("search"),
    testID: "workspace-nav-search",
  }

  const addAction: WorkspaceUtilityAction = {
    label: t("calendar.addLabel"),
    icon: { ios: "plus", android: "add" },
    onPress: () => workspaceNav.openPersonalEventForm(),
    testID: "workspace-nav-add",
  }

  const collapseAction: WorkspaceUtilityAction = {
    label: t("workspace.sidebar.toggle"),
    icon: { ios: "sidebar.left", android: "today" },
    onPress: actions.toggleSidebar,
    testID: "workspace-sidebar-toggle",
  }

  const calendarToggles: WorkspaceCalendarToggle[] = calendars.map((cal) => ({
    id: cal.id,
    name: effectiveCalendarName(cal.name, t("calendarSources.untitled")),
    visible: cal.visible,
    onToggle: () => {
      void calendarActions.setVisible(cal.id, !cal.visible)
    },
  }))

  const showSidebarToggleInMain =
    layout.navigationStyle === "sidebar" && !layout.sidebarVisible

  const calendarTrailingActions: HeaderToolbarAction[] = [
    {
      icon: { ios: "checklist", android: "check_circle" },
      accessibilityLabel: t("workspace.companion.tasks"),
      testID: "workspace-quick-tasks",
      onPress: () => actions.toggleCompanion("tasks"),
    },
    {
      icon: { ios: "clock.arrow.circlepath", android: "history" },
      accessibilityLabel: t("workspace.companion.activity"),
      testID: "workspace-quick-activity",
      onPress: () => actions.toggleCompanion("activity"),
    },
    {
      icon: { ios: "magnifyingglass", android: "search" },
      accessibilityLabel: t("workspace.companion.search"),
      testID: "workspace-quick-search",
      onPress: () => actions.toggleCompanion("search"),
    },
  ]

  const companionTabs: CompanionTabItem[] = [
    {
      id: "inspector",
      label: t("workspace.companion.details"),
      testID: "workspace-companion-tab-inspector",
    },
    {
      id: "tasks",
      label: t("workspace.companion.tasks"),
      testID: "workspace-companion-tab-tasks",
    },
    {
      id: "activity",
      label: t("workspace.companion.activity"),
      testID: "workspace-companion-tab-activity",
    },
    {
      id: "search",
      label: t("workspace.companion.search"),
      testID: "workspace-companion-tab-search",
    },
  ]

  const activeCompanion = layout.companionVisible
    ? openCompanionOf(state.companion)
    : null

  return (
    <SafeAreaView
      testID="adaptive-workspace-shell"
      edges={["top", "bottom", "left", "right"]}
      style={[
        styles.root,
        {
          backgroundColor: theme.calendarChrome,
          paddingBottom: layout.bottomBarInset,
        },
      ]}
    >
      <WorkspaceKeyboardShortcuts />
      {layout.navigationStyle === "topBar" ? (
        <WorkspaceTopBar
          destinations={destinations}
          activeSection={state.activeSection}
          onSelectSection={actions.setActiveSection}
          searchAction={searchAction}
          settingsDestination={settingsDestination}
          paddingLeft={layout.sharedTopBand?.left ?? 0}
          paddingRight={layout.sharedTopBand?.right ?? 0}
        />
      ) : null}

      <View style={styles.columns}>
        {layout.navigationStyle === "sidebar" && layout.sidebarVisible ? (
          <WorkspaceSidebar
            appTitle={t("app.name")}
            width={layout.sidebarWidth}
            destinations={destinations}
            activeSection={state.activeSection}
            onSelectSection={actions.setActiveSection}
            calendarsTitle={t("workspace.nav.calendars")}
            calendars={calendarToggles}
            searchAction={searchAction}
            settingsDestination={settingsDestination}
            collapseAction={collapseAction}
          />
        ) : null}

        {layout.navigationStyle === "rail" ? (
          <WorkspaceNavigationRail
            destinations={destinations}
            activeSection={state.activeSection}
            onSelectSection={actions.setActiveSection}
            addAction={addAction}
            searchAction={searchAction}
            settingsDestination={settingsDestination}
          />
        ) : null}

        <View
          testID="workspace-main-pane"
          style={[styles.mainPane, { backgroundColor: theme.background }]}
        >
          <PaneProvider
            presentation="pane"
            role="main"
            leadingAccessory={
              showSidebarToggleInMain ? (
                <WorkspaceSidebarToggle
                  label={t("workspace.sidebar.toggle")}
                  onPress={actions.toggleSidebar}
                />
              ) : undefined
            }
          >
            <SectionView
              section={state.activeSection}
              calendarActions={calendarTrailingActions}
            />
          </PaneProvider>
        </View>

        {activeCompanion !== null && layout.companionGap > 0 ? (
          <View
            testID="workspace-hinge-gap"
            style={[
              styles.hingeGap,
              {
                width: layout.companionGap,
                backgroundColor: theme.calendarChrome,
              },
            ]}
          />
        ) : null}

        {activeCompanion !== null ? (
          <View
            testID="workspace-companion-pane"
            style={[
              styles.companionPane,
              {
                width: layout.companionWidth,
                backgroundColor: theme.backgroundGrouped,
                borderLeftColor: theme.calendarGridLine,
                borderLeftWidth:
                  layout.companionGap > 0 ? 0 : StyleSheet.hairlineWidth,
              },
            ]}
          >
            <WorkspaceCompanionBar
              tabs={companionTabs}
              active={activeCompanion}
              onSelect={actions.setCompanion}
              onClose={actions.closeCompanion}
              closeLabel={t("workspace.companion.close")}
            />
            <View style={styles.companionBody}>
              <PaneProvider
                presentation="pane"
                role="companion"
                onClose={actions.closeCompanion}
                showCloseInHeader={false}
              >
                <CompanionView companion={activeCompanion} />
              </PaneProvider>
            </View>
          </View>
        ) : null}
      </View>
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  columns: {
    flex: 1,
    flexDirection: "row",
    minHeight: 0,
  },
  mainPane: {
    flex: 1,
    minWidth: 0,
  },
  hingeGap: {
    height: "100%",
  },
  companionPane: {
    height: "100%",
    flexDirection: "column",
  },
  companionBody: {
    flex: 1,
    minHeight: 0,
  },
})
