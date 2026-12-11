import { router, Stack } from "expo-router"
import type { TFunction } from "i18next"
import { useTranslation } from "react-i18next"
import {
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  type StyleProp,
  View,
  type ViewStyle,
} from "react-native"

import { FloatingAction, useHeaderActions } from "@/components/chrome"
import {
  ErrorNotice,
  headerScrollProps,
  pageContentInsets,
  RootPage,
  Separator,
  ThemedText,
  UndoBanner,
} from "@/design"
import { displayEventTitle, formatClockTime } from "@/features/calendar/data"
import {
  formatHomeDayName,
  formatUpdatedAt,
  isTomorrow,
} from "@/features/home/data"
import type { HubTask } from "@/features/tasks-hub/data"
import { Layout, Spacing, useTheme } from "@/theme"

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

// The Home tab root under its own native Stack:
// Open clean arrival header + full-width real Calendar preview surface on top,
// flowing into TimeCalendar's native grouped canvas for split Upcoming exams,
// Tasks (matching Event Details & Tasks Hub), and Next school day.
// Zero gradients, zero glows, zero all-caps, zero stats clutter.
export function HomeScreen() {
  const { t } = useTranslation()
  const theme = useTheme()
  const home = useHomeScreenController()
  const columns = useAgendaColumns(home.uses24HourClock)
  const headerActions = useHeaderActions({
    right: [
      {
        icon: { ios: "magnifyingglass", android: "search" },
        accessibilityLabel: t("search.open"),
        accessibilityHint: t("search.open.hint"),
        testID: "home-search",
        onPress: () => router.push("/search"),
      },
      {
        icon: { ios: "plus", android: "add" },
        accessibilityLabel: t("home.addPersonalEvent"),
        testID: "home-add-personal-event",
        platform: "ios",
        onPress: home.addEvent,
      },
    ],
  })
  const setup = home.mode === "setup"
  const tasks = useHomeTaskUndo()
  const insets = pageContentInsets("largeTitle")

  return (
    <View style={styles.container}>
      <Stack.Screen options={{ ...headerActions, title: home.greeting }} />
      <RootPage
        surface="grouped"
        scrollsUnderHeader
        testID="home-responsive-owner"
      >
        {({ laneStyle }) => (
          <ScrollView
            {...headerScrollProps(true)}
            testID="home-scroll"
            style={styles.scroll}
            scrollEnabled={!setup}
            bounces={!setup}
            contentContainerStyle={[
              styles.content,
              { paddingBottom: insets.paddingBottom },
              Platform.OS === "android" && styles.androidContent,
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
                  { paddingTop: insets.paddingTop },
                ]}
              >
                <HomeSetup
                  onImport={home.importCalendar}
                  onAddPersonalEvent={home.addEvent}
                />
              </View>
            ) : home.mode === "agenda" ? (
              <HomeAgendaPage
                home={home}
                columns={columns}
                laneStyle={laneStyle}
                topInset={Number(insets.paddingTop ?? 0)}
                onToggleTask={(task) => void tasks.toggle(task)}
                onDeleteTask={(task) => void tasks.remove(task)}
              />
            ) : null}
          </ScrollView>
        )}
      </RootPage>
      {tasks.undo === null ? (
        <FloatingAction
          icon={{ ios: "plus", android: "add" }}
          label={t("home.addPersonalEvent")}
          testID="home-add-personal-event"
          onPress={home.addEvent}
        />
      ) : (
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

function summaryText(t: TFunction, home: HomeScreenController): string {
  const clock = (date: Date) =>
    formatClockTime(date, home.locale, home.displayZone, home.uses24HourClock)

  if (home.activeToday && home.focus !== undefined) {
    const title = displayEventTitle(
      home.focus.event.title,
      t("calendar.event.noTitle"),
    )
    const freeAt = home.dayEnd === undefined ? undefined : clock(home.dayEnd)

    if (home.focus.kind === "live") {
      const until = clock(home.focus.event.endsAt)
      if (
        freeAt !== undefined &&
        home.dayEnd !== undefined &&
        home.dayEnd.getTime() > home.focus.event.endsAt.getTime()
      ) {
        return t("home.summary.inClassFreeAt", { title, until, freeAt })
      }
      return t("home.summary.inLastClassFreeAt", {
        title,
        freeAt: freeAt ?? until,
      })
    }

    const start = clock(home.focus.event.startsAt)
    if (freeAt !== undefined) {
      return t("home.summary.nextClassFreeAt", { title, start, freeAt })
    }
    return t("home.summary.nextClassAt", { title, start })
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
        ? t("home.summary.doneToday")
        : t("home.summary.doneTodayNext", {
            day: dayLabel,
            time: clock(home.nextDay.firstTimedStart),
          })
    }
    if (home.nextDay.firstTimedStart !== undefined) {
      return t("home.summary.noClassesNext", {
        day: dayLabel,
        time: clock(home.nextDay.firstTimedStart),
      })
    }
  }

  if (home.nextDay === undefined && home.allDay.length === 0) {
    return t(
      home.hasTimetable
        ? "home.summary.noClassesAhead"
        : "home.summary.nothingAhead",
      { count: FUTURE_WINDOW_DAYS },
    )
  }
  return t(
    home.needsCalendar ? "home.summary.noEvents" : "home.summary.noClasses",
  )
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

function HomeAgendaPage({
  home,
  columns,
  laneStyle,
  topInset,
  onToggleTask,
  onDeleteTask,
}: {
  home: HomeScreenController
  columns: AgendaColumns
  laneStyle: StyleProp<ViewStyle>
  topInset: number
  onToggleTask: (task: HubTask) => void
  onDeleteTask: (task: HubTask) => void
}) {
  const { t } = useTranslation()
  const theme = useTheme()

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
          <View style={styles.header}>
            {home.schoolName === undefined ? null : (
              <ThemedText
                testID="home-school"
                type="footnote"
                tone="secondary"
                numberOfLines={1}
              >
                {home.schoolName}
              </ThemedText>
            )}
            <ThemedText testID="home-date" type="callout" tone="secondary">
              {home.fullDate}
            </ThemedText>
            <HomeSummaryLine
              summary={summaryText(t, home)}
              status={home.syncStatus}
              offlineText={offlineText(t, home)}
              isSyncing={home.isSyncing}
              onRetry={home.sync}
            />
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
              onOpenToday={() => home.openCalendar(home.now)}
            />
          ) : (
            <HomeEveningSchedule
              remainingPersonal={home.remainingPersonal}
              nextDay={home.nextDay}
              finished={home.finished}
              holidayMessage={holidayMessage}
              updatedText={
                home.freshAt === undefined
                  ? undefined
                  : freshText(t, home, home.freshAt)
              }
              examIds={home.examIds}
              now={home.now}
              checklistProgress={home.checklistProgress}
              commands={home.eventCommands}
              locale={home.locale}
              displayZone={home.displayZone}
              uses24HourClock={home.uses24HourClock}
              onOpenDay={home.openCalendar}
            />
          )}
        </View>
      </View>
      <Separator />

      <View style={[laneStyle, styles.lowerCanvas]}>
        {home.needsCalendar ? (
          <HomeImportRow columns={columns} onImport={home.importCalendar} />
        ) : null}

        <HomeTasks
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
  androidContent: { paddingBottom: Layout.fabClearance },
  topSurface: {
    paddingBottom: Spacing.two,
    position: "relative",
  },
  topBounceCover: {
    position: "absolute",
    top: -TOP_BOUNCE_EXTEND,
    left: 0,
    right: 0,
    height: TOP_BOUNCE_EXTEND,
  },
  header: {
    gap: Spacing.half,
  },
  lowerCanvas: {
    paddingTop: Spacing.four,
  },
})
