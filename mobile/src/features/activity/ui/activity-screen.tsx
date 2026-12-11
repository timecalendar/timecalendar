import { Stack, useIsFocused } from "expo-router"
import { useEffect, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { RefreshControl, SectionList, StyleSheet, View } from "react-native"

import { HeaderToolbar, PaneHeader } from "@/components/chrome"
import {
  ErrorNotice,
  haptics,
  headerScrollProps,
  joinRowName,
  ListRow,
  type ListRowPosition,
  listRowPosition,
  ListSectionHeader,
  pageBlockStyle,
  pageContentInsets,
  RootPage,
  StatusView,
  usePaneContext,
} from "@/design"
import {
  loadOlderPage,
  markActivityRead,
  markActivityReadFromCache,
  useActivityLogs,
  useActivityScreenRefresh,
  useActivityState,
} from "@/features/activity/data"
import { dayKey } from "@/features/calendar/data/day-key"
import {
  formatEventDateRange,
  formatFullDateTime,
  resolveLocale,
} from "@/features/calendar/data/format"
import { eventRoute } from "@/features/calendar/data/routes"
import { useDisplayZone } from "@/features/settings/prefs"
import { useUses24HourClock } from "@/hooks/use-uses-24-hour-clock"
import { PageRhythm, useTheme } from "@/theme"
import { useWorkspaceLayout, useWorkspaceNavigation } from "@/workspace"

import {
  type ActivityFilter,
  type ActivityItem,
  type ActivitySection,
  buildActivitySections,
  filterActivitySections,
} from "./activity-items"
import { describeChangedItem, parseRange } from "./describe-change"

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
  const { logs, loaded } = useActivityLogs()
  const { unreadCount, olderPageComplete } = useActivityState()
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
          ios: "line.3.horizontal.decrease.circle" as const,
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

  return (
    <>
      {!isPane ? (
        <>
          <Stack.Screen options={{ title: t("activity.title") }} />
          {filterMenu !== undefined ? (
            <>
              <HeaderToolbar menu={filterMenu} />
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
                const time = formatFullDateTime(
                  section.log.createdAt,
                  locale,
                  displayZone,
                  uses24HourClock,
                )
                return (
                  // Sticky: it pins over the rows scrolling beneath it.
                  <ListSectionHeader
                    pinned
                    separated={section !== visibleSections[0]}
                    title={section.log.calendarName}
                    detail={time}
                    accessibilityLabel={t("activity.group.accessibilityLabel", {
                      calendar: section.log.calendarName,
                      time,
                    })}
                    testID={`activity-group-${section.log.id}`}
                  />
                )
              }}
              renderItem={({ item, index, section }) => (
                <ActivityItemRow
                  item={item}
                  position={listRowPosition(index, section.data.length)}
                  displayZone={displayZone}
                  onOpenEvent={
                    openEventInWorkspace
                      ? (uid, eventDayKey) =>
                          workspaceNav.openEvent(uid, { dayKey: eventDayKey })
                      : undefined
                  }
                  formatTime={(start, end) =>
                    formatEventDateRange(
                      start,
                      end,
                      locale,
                      false,
                      displayZone,
                      uses24HourClock,
                    )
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

const OVERLINE_TONE = {
  new: "positive",
  changed: "informational",
  cancelled: "destructive",
} as const

function ActivityItemRow({
  item,
  position,
  displayZone,
  onOpenEvent,
  formatTime,
}: {
  item: ActivityItem
  position: ListRowPosition
  displayZone: string
  onOpenEvent?: ((uid: string, eventDayKey?: string) => void) | undefined
  formatTime: (start: Date, end: Date) => string
}) {
  const { t } = useTranslation()
  const event = item.kind === "changed" ? item.change.newItem : item.event
  const range = parseRange(event)
  const time = range === null ? undefined : formatTime(...range)
  const differences =
    item.kind === "changed"
      ? describeChangedItem(
          item.change.previousItem,
          item.change.newItem,
          formatTime,
        )
      : []
  const changes = differences.map((difference) => {
    const values = {
      field: t(`activity.change.field.${difference.field}`),
      from: difference.from,
      to: difference.to,
    }
    return {
      line: t("activity.change.line", values),
      spoken: t("activity.change.spoken", values),
    }
  })
  const locationChanged = differences.some(
    (difference) => difference.field === "location",
  )
  const trimmedLocation = event.location?.trim()
  const location =
    !locationChanged && trimmedLocation ? trimmedLocation : undefined
  const row = {
    label: event.title,
    subtitle: time,
    details: [
      ...(location === undefined ? [] : [location]),
      ...changes.map((change) => change.line),
    ],
    overline: {
      text: t(`activity.kind.${item.kind}`),
      tone: OVERLINE_TONE[item.kind],
    },
    position,
    struck: item.kind === "cancelled",
    accessibilityLabel: joinRowName([
      t(`activity.item.${item.kind}.accessibilityLabel`, {
        title: event.title,
      }),
      time,
      location,
      ...changes.map((change) => change.spoken),
    ]),
    testID: `activity-${item.kind}-${event.uid}`,
  }

  if (item.kind === "cancelled") return <ListRow {...row} />
  if (onOpenEvent !== undefined) {
    const eventDayKey =
      range === null ? undefined : dayKey(range[0], displayZone)
    return (
      <ListRow
        {...row}
        onPress={() => onOpenEvent(event.uid, eventDayKey)}
        hint={t("activity.item.hint")}
      />
    )
  }
  return (
    <ListRow
      {...row}
      href={eventRoute(event.uid)}
      hint={t("activity.item.hint")}
    />
  )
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
