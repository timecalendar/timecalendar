import { Stack, useIsFocused } from "expo-router"
import { useEffect, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { RefreshControl, SectionList, StyleSheet, View } from "react-native"

import { HeaderToolbar, PaneHeader } from "@/components/chrome"
import { getScreenshotClockOverride } from "@/config/screenshot-mode"
import {
  ErrorNotice,
  haptics,
  headerScrollProps,
  joinRowName,
  listRowPosition,
  pageBlockStyle,
  pageContentInsets,
  RootPage,
  StatusView,
  usePaneContext,
} from "@/design"
import {
  type ActivityLog,
  loadOlderPage,
  markActivityRead,
  markActivityReadFromCache,
  useActivityLogs,
  useActivityScreenRefresh,
  useActivityState,
} from "@/features/activity/data"
import {
  effectiveCalendarName,
  useUserCalendarsSnapshot,
} from "@/features/calendar-sources/data"
import { resolveLocale } from "@/features/calendar/data/format"
import { useDisplayZone } from "@/features/settings/prefs"
import { checkAccount } from "@/features/sync/data/pull"
import { useUses24HourClock } from "@/hooks/use-uses-24-hour-clock"
import { PageRhythm, useTheme } from "@/theme"
import { useWorkspaceLayout, useWorkspaceNavigation } from "@/workspace"

import { formatActivitySyncTime } from "./activity-format"
import {
  type ActivityFilter,
  type ActivityItem,
  type ActivitySection,
  buildActivitySections,
  filterActivitySections,
} from "./activity-items"
import { ActivityRow } from "./activity-row"
import { ActivitySectionHeader } from "./activity-section-header"

const FILTERS: readonly ActivityFilter[] = [
  "all",
  "new",
  "changed",
  "cancelled",
]

export function ActivityView({
  onClose,
}: {
  onClose?: (() => void) | undefined
}) {
  const { t, i18n } = useTranslation()
  const theme = useTheme()
  const pane = usePaneContext()
  const isPane = pane.presentation === "pane"
  const workspaceLayout = useWorkspaceLayout()
  const workspaceNav = useWorkspaceNavigation()
  const locale = resolveLocale(i18n.language)
  const displayZone = useDisplayZone()
  const uses24HourClock = useUses24HourClock()
  const { logs, loaded: areLogsLoaded } = useActivityLogs()
  const { calendars, ready: areCalendarsReady } = useUserCalendarsSnapshot()
  // Without the calendars a header would show another name first.
  const loaded = areLogsLoaded && areCalendarsReady
  const { lastReadAt, unreadCount, olderPageComplete } = useActivityState()
  const [now] = useState(() => getScreenshotClockOverride() ?? new Date())
  const [sessionReadWatermark, setSessionReadWatermark] = useState<Date | null>(
    () => (unreadCount > 0 ? lastReadAt : null),
  )
  if (sessionReadWatermark === null && unreadCount > 0 && lastReadAt !== null) {
    setSessionReadWatermark(lastReadAt)
  }
  const {
    outcome: refreshOutcome,
    isRefreshing: refreshing,
    refresh,
  } = useActivityScreenRefresh()
  const [loadingOlder, setLoadingOlder] = useState(false)
  const [olderFailed, setOlderFailed] = useState(false)
  const olderInFlight = useRef(false)
  const cursorResetRefreshed = useRef(false)
  const markedOnMount = useRef(false)
  const isFocused = useIsFocused()
  const [query, setQuery] = useState("")
  const [filter, setFilter] = useState<ActivityFilter>("all")

  const sections = buildActivitySections(logs)
  const visibleSections = filterActivitySections(sections, filter, query)
  const hasItems = loaded && sections.length > 0
  const narrowed = filter !== "all" || query.trim().length > 0
  const refreshFailed =
    refreshOutcome?.status === "failed" ||
    refreshOutcome?.status === "too-many-calendars"

  useEffect(() => {
    if (markedOnMount.current && unreadCount === 0) return
    markedOnMount.current = true
    void markActivityReadFromCache().catch(() => {})
  }, [unreadCount])

  // The page this screen's own refresh stored is now on screen: its
  // server-issued `asOf` becomes the read watermark (D2), so later changes
  // count as unread against the server's clock, never the device's.
  const refreshedAsOf =
    refreshOutcome?.status === "updated" ? refreshOutcome.asOf : undefined
  useEffect(() => {
    if (!isFocused || refreshedAsOf === undefined) return
    void markActivityRead(refreshedAsOf).catch(() => {})
  }, [isFocused, refreshedAsOf])

  // The log has the name on the server: empty for a calendar imported in an account,
  // and not the one of the student after a rename. It serves a calendar that is gone.
  const calendarNames = new Map(calendars.map(({ id, name }) => [id, name]))
  const nameOf = ({ calendarId, calendarName }: ActivityLog) =>
    effectiveCalendarName(
      calendarNames.get(calendarId) ?? calendarName,
      t("userCalendars.namePlaceholder"),
    )

  const loadOlder = async () => {
    if (olderPageComplete || olderInFlight.current || sections.length === 0) {
      return
    }
    olderInFlight.current = true
    setLoadingOlder(true)
    // Promise `.finally`, not a try/finally block: the React Compiler does not
    // compile a `finally` clause.
    const outcome = await loadOlderPage().finally(() => {
      olderInFlight.current = false
      setLoadingOlder(false)
    })
    // A rejected cursor was cleared (D3); only a newest-page refresh stores a
    // fresh one, so the chain restarts there. Once per visit: a second reset
    // surfaces as the footer error rather than a refresh loop (G3-Mo6).
    if (outcome.status === "cursor-reset" && !cursorResetRefreshed.current) {
      cursorResetRefreshed.current = true
      setOlderFailed(false)
      refresh()
    } else {
      setOlderFailed(
        outcome.status === "failed" ||
          outcome.status === "cursor-reset" ||
          outcome.status === "no-calendars" ||
          outcome.status === "too-many-calendars",
      )
    }
  }

  const refreshControl = (
    <RefreshControl
      testID="activity-refresh-control"
      refreshing={refreshing}
      onRefresh={() => {
        haptics.selection()
        refresh()
        checkAccount()
      }}
      tintColor={theme.primary}
      colors={[theme.primary]}
      accessibilityLabel={t("activity.refresh.accessibilityLabel")}
    />
  )

  const filterMenu = hasItems
    ? {
        accessibilityLabel: t("activity.filter.accessibilityLabel"),
        icon: {
          ios: "line.3.horizontal.decrease" as const,
          android: "filter_list" as const,
        },
        testID: "activity-filter",
        sections: [
          {
            id: "kind",
            actions: FILTERS.map((option) => ({
              id: option,
              label: t(`activity.filter.${option}`),
              checked: option === filter,
              onPress: () => {
                haptics.selection()
                setFilter(option)
              },
            })),
          },
        ],
      }
    : undefined

  const openEventInWorkspace = isPane || workspaceLayout.usesSplitView
  const scrollsUnderHeader = !isPane && hasItems

  const syncTimeLabels = {
    today: (time: string) => t("activity.syncTime.today", { time }),
    yesterday: (time: string) => t("activity.syncTime.yesterday", { time }),
    date: (day: string, time: string) =>
      t("activity.syncTime.date", { day, time }),
  }

  return (
    <>
      {!isPane ? (
        <>
          <Stack.Screen options={{ title: t("activity.title") }} />
          {filterMenu !== undefined ? (
            <>
              <HeaderToolbar besideSearch menu={filterMenu} />
              <Stack.SearchBar
                autoCapitalize="none"
                hideWhenScrolling={false}
                onCancelButtonPress={() => setQuery("")}
                onChangeText={(event) => setQuery(event.nativeEvent.text)}
                onClose={() => setQuery("")}
                placeholder={t("activity.searchPlaceholder")}
              />
            </>
          ) : null}
        </>
      ) : (
        <PaneHeader
          title={t("activity.title")}
          menu={filterMenu}
          onClose={onClose ?? pane.onClose}
          closeAccessibilityLabel={t("workspace.companion.close")}
          testID="activity-pane-header"
        />
      )}
      <RootPage
        surface="grouped"
        scrollsUnderHeader={scrollsUnderHeader}
        testID="activity-layout-owner"
        lane="standard"
      >
        {({ laneStyle }) =>
          !loaded ? (
            <View style={[laneStyle, styles.stateLane]}>
              <StatusView
                kind="loading"
                presentation="screen"
                testID="activity-loading"
                title={t("activity.loading")}
              />
            </View>
          ) : sections.length === 0 && refreshFailed ? (
            <View style={[laneStyle, styles.stateLane]}>
              <StatusView
                kind="error"
                presentation="screen"
                testID="activity-empty-error"
                title={t("errors.loadTitle")}
                caption={t("activity.error.empty")}
                action={{
                  label: t("activity.retry"),
                  accessibilityLabel: t("activity.retry.accessibilityLabel"),
                  onPress: refresh,
                  testID: "activity-empty-retry",
                  busy: refreshing,
                }}
              />
            </View>
          ) : (
            <SectionList<ActivityItem, ActivitySection>
              testID="activity-section-list"
              {...headerScrollProps(scrollsUnderHeader)}
              sections={visibleSections}
              keyExtractor={(item) => item.key}
              stickySectionHeadersEnabled
              keyboardDismissMode="on-drag"
              keyboardShouldPersistTaps="handled"
              refreshControl={refreshControl}
              // A failed older page retries only from the footer action:
              // end-reached re-fires on every layout pass and would hammer a
              // failing endpoint (G3-Mo6).
              onEndReached={olderFailed ? undefined : loadOlder}
              ListHeaderComponent={
                refreshFailed ? (
                  <ErrorNotice
                    compact
                    style={pageBlockStyle}
                    testID="activity-cached-error"
                    message={t("activity.error.cached")}
                    action={{
                      label: t("activity.retry"),
                      accessibilityLabel: t(
                        "activity.retry.accessibilityLabel",
                      ),
                      onPress: refresh,
                      testID: "activity-refresh-retry",
                      busy: refreshing,
                    }}
                  />
                ) : undefined
              }
              ListEmptyComponent={
                sections.length > 0 && narrowed ? (
                  <StatusView
                    kind="empty"
                    testID="activity-no-results"
                    presentation="section"
                    title={t("activity.noResults")}
                    announcementKey="noResults"
                    symbol={{ ios: "magnifyingglass", android: "search" }}
                  />
                ) : (
                  <StatusView
                    kind="empty"
                    testID="activity-empty"
                    presentation="section"
                    title={t("activity.empty.title")}
                    caption={t("activity.empty.caption")}
                    symbol={{
                      ios: "clock.arrow.circlepath",
                      android: "history",
                    }}
                  />
                )
              }
              ListFooterComponent={
                <OlderFooter
                  loading={loadingOlder}
                  failed={olderFailed}
                  onRetry={loadOlder}
                />
              }
              contentContainerStyle={[
                laneStyle,
                pageContentInsets(),
                styles.grow,
              ]}
              renderSectionHeader={({ section }) => {
                const calendarName = nameOf(section.log)
                const syncTime = formatActivitySyncTime(
                  section.log.createdAt,
                  locale,
                  displayZone,
                  uses24HourClock,
                  now,
                  syncTimeLabels,
                )
                const groupUnreadCount =
                  sessionReadWatermark !== null &&
                  section.log.createdAt.getTime() >
                    sessionReadWatermark.getTime()
                    ? section.data.length
                    : 0
                const unreadLabel =
                  groupUnreadCount > 0
                    ? t("activity.group.unreadCount", {
                        count: groupUnreadCount,
                      })
                    : undefined
                return (
                  // Sticky: it pins over the rows scrolling beneath it.
                  <ActivitySectionHeader
                    pinned
                    separated={section !== visibleSections[0]}
                    syncTime={syncTime}
                    unreadLabel={unreadLabel}
                    calendarName={calendarName}
                    accessibilityLabel={joinRowName([
                      t("activity.group.accessibilityLabel", {
                        calendar: calendarName,
                        time: syncTime,
                      }),
                      unreadLabel,
                    ])}
                    testID={`activity-group-${section.log.id}`}
                  />
                )
              }}
              renderItem={({ item, index, section }) => (
                <ActivityRow
                  item={item}
                  position={listRowPosition(index, section.data.length)}
                  locale={locale}
                  displayZone={displayZone}
                  uses24HourClock={uses24HourClock}
                  now={now}
                  onOpenEvent={
                    openEventInWorkspace
                      ? (uid, eventDayKey) =>
                          workspaceNav.openEvent(
                            { uid },
                            { dayKey: eventDayKey },
                          )
                      : undefined
                  }
                />
              )}
            />
          )
        }
      </RootPage>
    </>
  )
}

export function ActivityScreen() {
  return <ActivityView />
}

function OlderFooter({
  loading,
  failed,
  onRetry,
}: {
  loading: boolean
  failed: boolean
  onRetry: () => void
}) {
  const { t } = useTranslation()
  if (loading) {
    return (
      <StatusView
        kind="loading"
        presentation="inline"
        testID="activity-older-loading"
        title={t("activity.older.loading")}
        style={styles.footer}
      />
    )
  }
  if (!failed) return null
  return (
    <ErrorNotice
      compact
      style={styles.footer}
      testID="activity-older-error"
      message={t("activity.older.error")}
      action={{
        label: t("activity.older.retry"),
        accessibilityLabel: t("activity.older.retry.accessibilityLabel"),
        onPress: onRetry,
        testID: "activity-older-retry",
      }}
    />
  )
}

const styles = StyleSheet.create({
  grow: { flexGrow: 1 },
  stateLane: { flex: 1, paddingTop: PageRhythm.contentTop },
  footer: { marginVertical: PageRhythm.sectionGap },
})
