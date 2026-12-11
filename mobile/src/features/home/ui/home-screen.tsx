import { router, Stack } from "expo-router"
import type { TFunction } from "i18next"
import { useTranslation } from "react-i18next"
import {
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from "react-native"

import { FloatingAction, useHeaderActions } from "@/components/chrome"
import {
  ErrorNotice,
  headerScrollProps,
  pageContentInsets,
  RootPage,
  UndoBanner,
} from "@/design"
import { formatClockTime } from "@/features/calendar/data"
import { formatUpdatedAt } from "@/features/home/data"
import type { HubTask } from "@/features/tasks-hub/data"
import { Layout, PageRhythm, Spacing, useTheme } from "@/theme"

import {
  type AgendaColumns,
  countsLabel,
  useAgendaColumns,
} from "./home-screen/agenda-columns"
import { HomeAgenda } from "./home-screen/home-agenda"
import { HomeNextDay, HomeNextDayLine } from "./home-screen/home-next-day"
import { HomeDayCard, homeCanvasBleed } from "./home-screen/home-section"
import { HomeImportRow, HomeSetup } from "./home-screen/home-setup"
import {
  HomeSummaryLine,
  HomeUpdatedLine,
} from "./home-screen/home-summary-line"
import { HomeTasks, useHomeTaskUndo } from "./home-screen/home-tasks"
import {
  FUTURE_WINDOW_DAYS,
  type HomeScreenController,
  useHomeScreenController,
} from "./home-screen/use-home-screen-controller"

// The Home tab root under its own native Stack. The large title is today's
// date (the tab keeps its "Home" label); the line below it states the day's
// facts or why they may be stale. The screen changes shape by state — loading,
// a first-run setup canvas, or the day's agenda with what comes next — instead
// of stacking empty sections. The create idiom is ADR 075's: a trailing iOS bar
// item, an Android M3 FAB, one label and one testID for the pair.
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

  return (
    <View style={styles.container}>
      <Stack.Screen options={{ ...headerActions, title: home.title }} />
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
            // The setup canvas is one centered message: nothing to scroll.
            scrollEnabled={!setup}
            bounces={!setup}
            contentContainerStyle={[
              styles.content,
              pageContentInsets("largeTitle"),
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
            <View style={[laneStyle, styles.lane]}>
              {home.mode === "setup" ? (
                <HomeSetup
                  onImport={home.importCalendar}
                  onAddPersonalEvent={home.addEvent}
                />
              ) : home.mode === "agenda" ? (
                <HomeAgendaPage
                  home={home}
                  columns={columns}
                  onToggleTask={(task) => void tasks.toggle(task)}
                  onDeleteTask={(task) => void tasks.remove(task)}
                />
              ) : null}
            </View>
          </ScrollView>
        )}
      </RootPage>
      {/* The Undo banner and the Android FAB share the bottom edge: the FAB
      steps aside while Undo is on screen, as on the Tasks screen. */}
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
  const counts = countsLabel(t, home.counts)
  if (counts !== undefined) return counts
  // Nothing today and nothing ahead: one message says both. With a timetable
  // held it names the classes, so a holiday import still reads as landed.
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
  onToggleTask,
  onDeleteTask,
}: {
  home: HomeScreenController
  columns: AgendaColumns
  onToggleTask: (task: HubTask) => void
  onDeleteTask: (task: HubTask) => void
}) {
  const { t } = useTranslation()
  // Once nothing timed is left today (a free day or its end), what comes next
  // matters most, so it rises to the top and takes the screen's card.
  const comingUpFirst = home.remaining.length === 0
  const hasTodayRows =
    home.allDay.length + home.finished.length + home.remaining.length > 0
  const agendaProps = {
    allDay: home.allDay,
    finished: home.finished,
    remaining: home.remaining,
    focus: home.focus,
    examIds: home.examIds,
    now: home.now,
    checklistProgress: home.checklistProgress,
    commands: home.eventCommands,
    columns,
    locale: home.locale,
    displayZone: home.displayZone,
    uses24HourClock: home.uses24HourClock,
  }
  // While today runs, the next day is one line under its card; once today is
  // over, it takes the card with its rows.
  const shown = home.nextDayShown
  const nextDay =
    shown === undefined ? null : comingUpFirst ? (
      <HomeNextDay
        nextDay={shown.day}
        preview={shown.preview}
        primary
        now={home.now}
        examIds={home.examIds}
        checklistProgress={home.checklistProgress}
        commands={home.eventCommands}
        columns={columns}
        locale={home.locale}
        displayZone={home.displayZone}
        uses24HourClock={home.uses24HourClock}
        onOpenDay={home.openCalendar}
      />
    ) : (
      <HomeNextDayLine
        nextDay={shown.day}
        now={home.now}
        locale={home.locale}
        displayZone={home.displayZone}
        uses24HourClock={home.uses24HourClock}
        onOpenDay={home.openCalendar}
      />
    )
  const tasks = (
    <HomeTasks
      locale={home.locale}
      uses24HourClock={home.uses24HourClock}
      onToggle={onToggleTask}
      onDelete={onDeleteTask}
      onOpenTasks={home.openTasks}
    />
  )

  return (
    <>
      <View style={styles.header}>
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
      {home.needsCalendar ? (
        <HomeImportRow columns={columns} onImport={home.importCalendar} />
      ) : null}
      {comingUpFirst ? (
        <>
          {nextDay}
          {tasks}
          {hasTodayRows ? (
            <View style={[styles.later, homeCanvasBleed]}>
              <HomeAgenda {...agendaProps} title={t("home.today.title")} />
            </View>
          ) : null}
        </>
      ) : (
        <>
          <HomeDayCard testID="home-today-card">
            <HomeAgenda {...agendaProps} />
          </HomeDayCard>
          {nextDay}
          {tasks}
        </>
      )}
      {home.freshAt === undefined ? null : (
        <View style={styles.later}>
          <HomeUpdatedLine text={freshText(t, home, home.freshAt)} />
        </View>
      )}
    </>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  scroll: { flex: 1 },
  content: { flexGrow: 1 },
  lane: { flexGrow: 1 },
  androidContent: { paddingBottom: Layout.fabClearance },
  header: { gap: Spacing.twoHalf, marginBottom: Spacing.three },
  // The blocks after the sections start one section gap below them.
  later: { marginTop: PageRhythm.sectionGap },
})
