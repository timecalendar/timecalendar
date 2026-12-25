import { Stack } from "expo-router"
import type { TFunction } from "i18next"
import { useContext, useState } from "react"
import { useTranslation } from "react-i18next"
import {
  Animated,
  Platform,
  Pressable,
  RefreshControl,
  StyleSheet,
  type StyleProp,
  View,
  type ViewStyle,
} from "react-native"
import { SafeAreaInsetsContext } from "react-native-safe-area-context"

import {
  type HeaderToolbarAction,
  PaneHeader,
  useHeaderActions,
} from "@/components/chrome"
import {
  ErrorNotice,
  headerScrollProps,
  Icon,
  pageContentInsets,
  RootPage,
  Separator,
  ThemedText,
  UndoBanner,
  useIsPane,
} from "@/design"
import {
  HomeAccountLines,
  useHomeAccountLines,
} from "@/features/account/ui/trouble"
import { HomeStoppedCalendars } from "@/features/calendar-sources/ui/stopped/home-line"
import { formatClockTime } from "@/features/calendar/data"
import {
  formatHomeDayName,
  formatUpdatedAt,
  isTomorrow,
} from "@/features/home/data"
import { type HubTask, useTasksHub } from "@/features/tasks-hub/data"
import {
  IconSize,
  MinTouchTarget,
  Radii,
  Spacing,
  StateOpacity,
  useTheme,
} from "@/theme"
import { useWorkspaceLayout, useWorkspaceNavigation } from "@/workspace"

import {
  type AgendaColumns,
  useAgendaColumns,
} from "./home-screen/agenda-columns"
import {
  HomeAllDayStrip,
  HomeEveningSchedule,
  HomeRestOfToday,
} from "./home-screen/home-calendar-preview"
import { HomeNextDayCard } from "./home-screen/home-next-day"
import { HomeImportRow, HomeSetup } from "./home-screen/home-setup"
import { HomeSummaryLine } from "./home-screen/home-summary-line"
import { HomeTasks, useHomeTaskUndo } from "./home-screen/home-tasks"
import {
  FUTURE_WINDOW_DAYS,
  type HomeScreenController,
  useHomeScreenController,
} from "./home-screen/use-home-screen-controller"

const TOP_BOUNCE_EXTEND = 420
const HEADER_ICON_BUTTON_SIZE = 36
const HEADER_ICON_HIT_SLOP = Math.ceil(
  (MinTouchTarget - HEADER_ICON_BUTTON_SIZE) / 2,
)
const STICKY_FADE_START_Y = 20
const STICKY_FADE_END_Y = 44
const STICKY_BAR_HEIGHT = 52
// Reserve room on the right of the inline title for the pinned Search + Add
// icon buttons so long titles never collide with them at y = 0.
const HEADER_ACTIONS_CLEARANCE =
  HEADER_ICON_BUTTON_SIZE * 2 + Spacing.one + Spacing.half + Spacing.two

/** The setup fills the page and does not scroll, unless a line stands above it. */
const isSetupAlone = (
  { mode }: HomeScreenController,
  lines: ReturnType<typeof useHomeAccountLines>,
) => mode === "setup" && lines.isEmpty

/** On iOS the header already keeps the page under the status bar. */
const getTopInset = (safeTop: number, compactHeight: boolean) =>
  Platform.OS === "ios"
    ? compactHeight
      ? Spacing.half
      : Spacing.one
    : safeTop + (compactHeight ? Spacing.one : Spacing.two)

// The Home tab root:
// Open clean arrival header + full-width real Calendar preview surface on top,
// flowing into TimeCalendar's native grouped canvas (#F2F2F7 light / #000 dark)
// with crisp white cards for split Upcoming exams, Tasks, and Next school day.
// Zero gradients, zero glows, zero all-caps, zero stats clutter.
export function HomeScreen() {
  const { t } = useTranslation()
  const theme = useTheme()
  const isPane = useIsPane()
  const { heightClass } = useWorkspaceLayout()
  const workspaceNav = useWorkspaceNavigation()
  const safeInsets = useContext(SafeAreaInsetsContext) ?? {
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  }
  const home = useHomeScreenController()
  const columns = useAgendaColumns(home.uses24HourClock)
  const onSearch = () => workspaceNav.openSearch()
  const searchAction: HeaderToolbarAction = {
    icon: { ios: "magnifyingglass", android: "search" },
    accessibilityLabel: t("search.open"),
    testID: "home-search",
    onPress: onSearch,
  }
  const addAction: HeaderToolbarAction = {
    icon: { ios: "plus", android: "add" },
    accessibilityLabel: t("home.addPersonalEvent"),
    testID: "home-add-personal-event",
    onPress: home.addEvent,
  }
  const headerActions = useHeaderActions({
    right: [
      {
        ...searchAction,
        accessibilityHint: t("search.open.hint"),
      },
      {
        ...addAction,
        platform: "ios",
      },
    ],
  })
  const accountLines = useHomeAccountLines()
  const fillsPage = isSetupAlone(home, accountLines)
  const tasks = useHomeTaskUndo()
  const pageInsets = pageContentInsets("largeTitle")
  const ios = Platform.OS === "ios"
  const appTitle = t("app.name")
  const compactHeight = !isPane && heightClass === "short"
  const topInset = isPane
    ? Spacing.two
    : getTopInset(safeInsets.top, compactHeight)
  const scrollsUnderHeader = !isPane && ios
  const [scrollY] = useState(() => new Animated.Value(0))
  const stickyOpacity = scrollY.interpolate({
    inputRange: [STICKY_FADE_START_Y, STICKY_FADE_END_Y],
    outputRange: [0, 1],
    extrapolate: "clamp",
  })

  const onScroll =
    isPane || ios
      ? undefined
      : Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], {
          useNativeDriver: true,
        })

  return (
    <View style={styles.container}>
      {isPane ? (
        <PaneHeader
          title={appTitle}
          actions={[searchAction, addAction]}
          testID="home-pane-header"
        />
      ) : (
        <Stack.Screen
          options={{
            ...(ios ? headerActions : { headerShown: false }),
            title: appTitle,
          }}
        />
      )}
      <RootPage
        surface="grouped"
        scrollsUnderHeader={scrollsUnderHeader}
        testID="home-responsive-owner"
      >
        {({ laneStyle }) => (
          <>
            <Animated.ScrollView
              {...headerScrollProps(scrollsUnderHeader)}
              testID="home-scroll"
              style={styles.scroll}
              scrollEnabled={!fillsPage}
              bounces={!fillsPage}
              onScroll={onScroll}
              scrollEventThrottle={16}
              contentContainerStyle={[
                styles.content,
                { paddingBottom: pageInsets.paddingBottom },
              ]}
              refreshControl={
                home.mode === "agenda" ? (
                  <RefreshControl
                    testID="home-refresh"
                    refreshing={home.isSyncing}
                    onRefresh={home.refresh}
                    tintColor={theme.primary}
                    colors={[theme.primary]}
                    accessibilityLabel={t("calendar.sync.refreshingLabel")}
                  />
                ) : undefined
              }
            >
              {home.mode === "setup" ? (
                <View
                  style={[
                    laneStyle,
                    styles.setupLane,
                    { paddingTop: topInset },
                  ]}
                >
                  <HomeAccountLines
                    lines={accountLines}
                    updatedText={undefined}
                  />
                  <HomeSetup
                    onImport={home.importCalendar}
                    onAddPersonalEvent={home.addEvent}
                  />
                </View>
              ) : home.mode === "agenda" ? (
                <HomeAgendaPage
                  home={home}
                  accountLines={accountLines}
                  appTitle={appTitle}
                  columns={columns}
                  laneStyle={laneStyle}
                  topInset={topInset}
                  compactHeight={compactHeight}
                  showInlineHeader={!isPane && !ios}
                  onToggleTask={(task) => void tasks.toggle(task)}
                  onDeleteTask={(task) => void tasks.remove(task)}
                />
              ) : null}
            </Animated.ScrollView>
            {!isPane && !ios && home.mode === "agenda" ? (
              <View
                testID="home-android-top-chrome"
                pointerEvents="box-none"
                style={styles.stickyChrome}
              >
                <View
                  pointerEvents="none"
                  style={{
                    height: safeInsets.top,
                    backgroundColor: theme.calendarCanvas,
                  }}
                />
                <View pointerEvents="box-none" style={styles.stickyBarSlot}>
                  <Animated.View
                    testID="home-sticky-header"
                    pointerEvents="none"
                    style={[
                      styles.stickyBackdrop,
                      {
                        backgroundColor: theme.calendarCanvas,
                        opacity: stickyOpacity,
                      },
                    ]}
                  >
                    <View style={[laneStyle, styles.stickyTitleRow]}>
                      <ThemedText
                        type="headline"
                        numberOfLines={1}
                        style={styles.stickyTitle}
                      >
                        {appTitle}
                      </ThemedText>
                    </View>
                    <Separator color={theme.calendarGridLine} />
                  </Animated.View>
                  <View
                    pointerEvents="box-none"
                    style={[laneStyle, styles.pinnedActionsRow]}
                  >
                    <View style={styles.inlineHeaderActions}>
                      <HeaderIconButton
                        icon={{ ios: "magnifyingglass", android: "search" }}
                        accessibilityLabel={t("search.open")}
                        accessibilityHint={t("search.open.hint")}
                        testID="home-search"
                        onPress={onSearch}
                      />
                      <HeaderIconButton
                        icon={{ ios: "plus", android: "add" }}
                        accessibilityLabel={t("home.addPersonalEvent")}
                        testID="home-add-personal-event"
                        onPress={home.addEvent}
                      />
                    </View>
                  </View>
                </View>
              </View>
            ) : null}
          </>
        )}
      </RootPage>
      {tasks.undo === null ? null : (
        <UndoBanner
          key={`${tasks.undo.kind}-${tasks.undo.item.uuid}`}
          message={t(
            tasks.undo.kind === "completed"
              ? "tasksHub.undo.message"
              : "tasksHub.undo.deleted",
          )}
          action={{ label: t("tasksHub.undo.action"), onPress: tasks.undoLast }}
          testID="home-tasks-undo"
        />
      )}
    </View>
  )
}

export const HomeView = HomeScreen

function summaryInfo(
  t: TFunction,
  home: HomeScreenController,
  openTasksCount: number,
): { text: string; highlightTail: boolean } {
  const clock = (date: Date) =>
    formatClockTime(date, home.locale, home.displayZone, home.uses24HourClock)

  if (home.activeToday && home.focus !== undefined) {
    const freeAt = home.dayEnd === undefined ? undefined : clock(home.dayEnd)

    if (home.focus.kind === "live") {
      const until = clock(home.focus.event.endsAt)
      if (
        freeAt !== undefined &&
        home.dayEnd !== undefined &&
        home.dayEnd.getTime() > home.focus.event.endsAt.getTime()
      ) {
        return {
          text: t("home.summary.inClassFreeAt", { until, freeAt }),
          highlightTail: true,
        }
      }
      return {
        text: t("home.summary.inLastClassFreeAt", {
          freeAt: freeAt ?? until,
        }),
        highlightTail: true,
      }
    }

    const start = clock(home.focus.event.startsAt)
    if (freeAt !== undefined) {
      return {
        text: t("home.summary.nextClassFreeAt", { start, freeAt }),
        highlightTail: true,
      }
    }
    return {
      text: t("home.summary.nextClassAt", { start }),
      highlightTail: false,
    }
  }

  if (home.nextDay !== undefined) {
    const dayLabel = isTomorrow(home.nextDay.day, home.now, home.displayZone)
      ? t("home.nextDay.tomorrow")
      : formatHomeDayName(
          home.nextDay.day,
          home.now,
          home.locale,
          home.displayZone,
        )
    if (home.counts.classes > 0) {
      return home.nextDay.firstTimedStart === undefined
        ? { text: t("home.summary.doneToday"), highlightTail: false }
        : {
            text: t("home.summary.doneTodayNext", {
              day: dayLabel,
              time: clock(home.nextDay.firstTimedStart),
            }),
            highlightTail: true,
          }
    }
    if (home.nextDay.firstTimedStart !== undefined) {
      if (!home.activeToday && openTasksCount > 0) {
        return {
          text: t("home.summary.noClassesNextWithTasks", {
            day: dayLabel,
            time: clock(home.nextDay.firstTimedStart),
            count: openTasksCount,
          }),
          highlightTail: true,
        }
      }
      return {
        text: t("home.summary.noClassesNext", {
          day: dayLabel,
          time: clock(home.nextDay.firstTimedStart),
        }),
        highlightTail: true,
      }
    }
  }

  if (home.nextDay === undefined && home.allDay.length === 0) {
    return {
      text: t(
        home.hasTimetable
          ? "home.summary.noClassesAhead"
          : "home.summary.nothingAhead",
        { count: FUTURE_WINDOW_DAYS },
      ),
      highlightTail: false,
    }
  }
  return {
    text: t(
      home.needsCalendar ? "home.summary.noEvents" : "home.summary.noClasses",
    ),
    highlightTail: false,
  }
}

function updatedAtLabel(home: HomeScreenController, updatedAt: Date) {
  const time = (date: Date) =>
    formatClockTime(date, home.locale, home.displayZone, home.uses24HourClock)
  return formatUpdatedAt(
    updatedAt,
    home.now,
    home.locale,
    home.displayZone,
    time,
  )
}

function offlineText(t: TFunction, home: HomeScreenController): string {
  if (home.updatedAt === undefined) return t("home.status.offline")
  const updated = updatedAtLabel(home, home.updatedAt)
  return updated.sameDay
    ? t("home.status.offlineUpdatedTime", { time: updated.text })
    : t("home.status.offlineUpdatedDay", { date: updated.text })
}

function freshText(t: TFunction, home: HomeScreenController, freshAt: Date) {
  const updated = updatedAtLabel(home, freshAt)
  return updated.sameDay
    ? t("home.status.updatedTime", { time: updated.text })
    : t("home.status.updatedDay", { date: updated.text })
}

function HeaderIconButton({
  icon,
  accessibilityLabel,
  accessibilityHint,
  testID,
  onPress,
}: {
  icon: { ios: "magnifyingglass" | "plus"; android: "search" | "add" }
  accessibilityLabel: string
  accessibilityHint?: string | undefined
  testID: string
  onPress: () => void
}) {
  const theme = useTheme()
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      hitSlop={HEADER_ICON_HIT_SLOP}
      onPress={onPress}
      android_ripple={{ color: theme.ripple, foreground: true }}
      style={({ pressed }) => [
        styles.headerIconButton,
        { backgroundColor: theme.backgroundElement },
        pressed && Platform.OS === "ios" ? styles.pressed : null,
      ]}
    >
      <Icon
        ios={icon.ios}
        android={icon.android}
        size={IconSize.medium + Spacing.half}
        color={theme.text}
        scaling="fixed"
      />
    </Pressable>
  )
}

function HomeAgendaPage({
  home,
  accountLines,
  appTitle,
  columns,
  laneStyle,
  topInset,
  compactHeight,
  showInlineHeader,
  onToggleTask,
  onDeleteTask,
}: {
  home: HomeScreenController
  accountLines: ReturnType<typeof useHomeAccountLines>
  appTitle: string
  columns: AgendaColumns
  laneStyle: StyleProp<ViewStyle>
  topInset: number
  compactHeight: boolean
  showInlineHeader: boolean
  onToggleTask: (task: HubTask) => void
  onDeleteTask: (task: HubTask) => void
}) {
  const { t } = useTranslation()
  const theme = useTheme()
  const tasksHub = useTasksHub()
  const openTasksCount = tasksHub.ready ? tasksHub.summary.open : 0
  const summary = summaryInfo(t, home, openTasksCount)
  const updatedText =
    home.freshAt === undefined ? undefined : freshText(t, home, home.freshAt)

  const holidayMessage = t(
    home.hasTimetable
      ? "home.summary.noClassesAhead"
      : "home.summary.nothingAhead",
    { count: FUTURE_WINDOW_DAYS },
  )

  return (
    <>
      <View
        testID="home-top-surface"
        style={[
          styles.topSurface,
          {
            backgroundColor: theme.calendarCanvas,
            paddingTop: topInset,
          },
        ]}
      >
        <View
          pointerEvents="none"
          style={[
            styles.topBounceCover,
            { backgroundColor: theme.calendarCanvas },
          ]}
        />
        <View style={laneStyle}>
          <View
            testID="home-header"
            style={[styles.header, compactHeight ? styles.headerShort : null]}
          >
            {showInlineHeader ? (
              <View style={styles.inlineHeaderRow}>
                <ThemedText
                  testID="home-greeting"
                  type="title"
                  numberOfLines={1}
                  style={styles.greeting}
                >
                  {appTitle}
                </ThemedText>
              </View>
            ) : null}
            <ThemedText testID="home-date" type="callout" tone="secondary">
              {home.fullDate}
            </ThemedText>
            <HomeSummaryLine
              summary={summary.text}
              highlightTail={summary.highlightTail}
              status={home.syncStatus}
              offlineText={offlineText(t, home)}
              isSyncing={home.isSyncing}
              onRetry={home.sync}
            />
            <HomeAccountLines lines={accountLines} updatedText={updatedText} />
            <HomeStoppedCalendars calendars={home.calendars} />
            {home.hideFailed ? (
              <ErrorNotice
                compact
                testID="home-hide-error"
                message={t("home.event.hideError")}
              />
            ) : null}
          </View>

          <HomeAllDayStrip
            events={home.allDay}
            examIds={home.examIds}
            checklistProgress={home.checklistProgress}
            commands={home.eventCommands}
            locale={home.locale}
            displayZone={home.displayZone}
            uses24HourClock={home.uses24HourClock}
          />
        </View>

        {home.activeToday ? (
          <HomeRestOfToday
            remaining={home.remaining}
            finished={home.finished}
            focus={home.focus}
            examIds={home.examIds}
            now={home.now}
            checklistProgress={home.checklistProgress}
            commands={home.eventCommands}
            locale={home.locale}
            displayZone={home.displayZone}
            uses24HourClock={home.uses24HourClock}
            laneStyle={laneStyle}
            onOpenToday={() => home.openCalendar(home.now)}
          />
        ) : (
          <HomeEveningSchedule
            remainingPersonal={home.remainingPersonal}
            nextDay={home.nextDay}
            finished={home.finished}
            holidayMessage={holidayMessage}
            // Written once: with "Sync paused" when there is that to say.
            updatedText={accountLines.isPaused ? undefined : updatedText}
            examIds={home.examIds}
            now={home.now}
            checklistProgress={home.checklistProgress}
            commands={home.eventCommands}
            locale={home.locale}
            displayZone={home.displayZone}
            uses24HourClock={home.uses24HourClock}
            laneStyle={laneStyle}
            onOpenDay={home.openCalendar}
          />
        )}
      </View>
      <Separator color={theme.calendarGridLine} />

      <View
        testID="home-lower-canvas"
        style={[
          laneStyle,
          styles.lowerCanvas,
          compactHeight ? styles.lowerCanvasShort : null,
        ]}
      >
        {home.needsCalendar ? (
          <HomeImportRow columns={columns} onImport={home.importCalendar} />
        ) : null}

        <HomeTasks
          hub={tasksHub}
          locale={home.locale}
          uses24HourClock={home.uses24HourClock}
          unreadActivityCount={home.unreadActivityCount}
          onToggle={onToggleTask}
          onDelete={onDeleteTask}
          onOpenTasks={home.openTasks}
          onAddTask={home.addTask}
          onOpenActivity={home.openActivity}
        />

        {home.activeToday && home.nextDay !== undefined ? (
          <HomeNextDayCard
            nextDay={home.nextDay}
            now={home.now}
            locale={home.locale}
            displayZone={home.displayZone}
            uses24HourClock={home.uses24HourClock}
            onOpenDay={home.openCalendar}
          />
        ) : null}
      </View>
    </>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  scroll: { flex: 1 },
  content: { flexGrow: 1 },
  setupLane: { flexGrow: 1 },
  topSurface: {
    position: "relative",
  },
  topBounceCover: {
    position: "absolute",
    top: -TOP_BOUNCE_EXTEND,
    left: 0,
    right: 0,
    height: TOP_BOUNCE_EXTEND,
  },
  stickyChrome: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    zIndex: 10,
  },
  stickyBarSlot: {
    height: STICKY_BAR_HEIGHT,
    position: "relative",
    justifyContent: "center",
  },
  stickyBackdrop: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    justifyContent: "space-between",
  },
  stickyTitleRow: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
  },
  stickyTitle: {
    flex: 1,
    paddingEnd: HEADER_ACTIONS_CLEARANCE,
  },
  pinnedActionsRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
  },
  header: {
    gap: Spacing.half,
  },
  headerShort: {
    gap: 0,
  },
  inlineHeaderRow: {
    height: STICKY_BAR_HEIGHT - Spacing.two,
    justifyContent: "center",
    marginBottom: Spacing.half,
  },
  greeting: {
    paddingEnd: HEADER_ACTIONS_CLEARANCE,
  },
  inlineHeaderActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.one + Spacing.half,
  },
  headerIconButton: {
    width: HEADER_ICON_BUTTON_SIZE,
    height: HEADER_ICON_BUTTON_SIZE,
    borderRadius: Radii.medium + Spacing.half,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  pressed: { opacity: StateOpacity.pressed },
  lowerCanvas: {
    paddingTop: Spacing.three,
  },
  lowerCanvasShort: {
    paddingTop: Spacing.two,
  },
})
