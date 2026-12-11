import { router, Stack } from "expo-router"
import type { TFunction } from "i18next"
import { useState } from "react"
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
  ThemedText,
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
import {
  HomeAllDayStrip,
  HomeEarlierDisclosure,
  HomeLaterToday,
  HomeStillTodayStrip,
} from "./home-screen/home-agenda"
import { HomeNextDayLine } from "./home-screen/home-next-day"
import {
  HomeNowStageEvent,
  HomeNowStageHoliday,
  HomeNowStageNextDay,
} from "./home-screen/home-now-stage"
import { homeCanvasBleed } from "./home-screen/home-section"
import { HomeImportRow, HomeSetup } from "./home-screen/home-setup"
import { HomeSummaryLine } from "./home-screen/home-summary-line"
import { HomeTasks, useHomeTaskUndo } from "./home-screen/home-tasks"
import {
  FUTURE_WINDOW_DAYS,
  type HomeScreenController,
  useHomeScreenController,
} from "./home-screen/use-home-screen-controller"

// The Home tab root under its own native Stack: "The Quiet Now Stage".
// Open plain canvas (no grouped card-sea), warm time-of-day arrival in the
// native header, one crisp architectural Focal Stage for what matters right
// now (no left-border stripe, no pill badges, no live-tracker progress bar),
// progressive disclosure for the rest of today, unboxed Prep & deadlines with
// inline task ticking + Undo, and a whisper-quiet Tomorrow compass.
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
      <Stack.Screen options={{ ...headerActions, title: home.greeting }} />
      <RootPage
        surface="plain"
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
  if (counts !== undefined) {
    if (home.activeToday && home.dayEnd !== undefined) {
      const endTime = formatClockTime(
        home.dayEnd,
        home.locale,
        home.displayZone,
        home.uses24HourClock,
      )
      return t("home.summary.until", { counts, time: endTime })
    }
    return counts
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
  onToggleTask,
  onDeleteTask,
}: {
  home: HomeScreenController
  columns: AgendaColumns
  onToggleTask: (task: HubTask) => void
  onDeleteTask: (task: HubTask) => void
}) {
  const { t } = useTranslation()
  const [showEveningEarlier, setShowEveningEarlier] = useState(false)

  // Remaining events after the Focal Stage event (zero duplication).
  const focusId = home.focus?.event.id
  const laterEvents =
    focusId === undefined
      ? home.remaining
      : home.remaining.filter((event) => event.id !== focusId)

  const tasks = (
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
  )

  const holidayMessage = t(
    home.hasTimetable
      ? "home.summary.noClassesAhead"
      : "home.summary.nothingAhead",
    { count: FUTURE_WINDOW_DAYS },
  )

  return (
    <>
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
        <ThemedText testID="home-date" type="headline">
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

      {home.needsCalendar ? (
        <HomeImportRow columns={columns} onImport={home.importCalendar} />
      ) : null}

      <HomeAllDayStrip
        events={home.allDay}
        examIds={home.examIds}
        checklistProgress={home.checklistProgress}
        commands={home.eventCommands}
        columns={columns}
      />

      {home.activeToday ? (
        <>
          {home.focus === undefined ? null : (
            <HomeNowStageEvent
              focus={home.focus}
              exam={home.examIds.has(home.focus.event.id)}
              progress={home.checklistProgress.get(home.focus.event.id)}
              columns={columns}
              locale={home.locale}
              displayZone={home.displayZone}
              uses24HourClock={home.uses24HourClock}
              commands={home.eventCommands}
            />
          )}
          <HomeLaterToday
            finished={home.finished}
            later={laterEvents}
            focus={home.focus}
            dayEnd={home.dayEnd}
            examIds={home.examIds}
            now={home.now}
            checklistProgress={home.checklistProgress}
            commands={home.eventCommands}
            columns={columns}
            locale={home.locale}
            displayZone={home.displayZone}
            uses24HourClock={home.uses24HourClock}
            onOpenToday={() => home.openCalendar(home.now)}
          />
          {tasks}
          {home.nextDay === undefined ? null : (
            <HomeNextDayLine
              nextDay={home.nextDay}
              now={home.now}
              locale={home.locale}
              displayZone={home.displayZone}
              uses24HourClock={home.uses24HourClock}
              onOpenDay={home.openCalendar}
            />
          )}
        </>
      ) : (
        <>
          <HomeStillTodayStrip
            events={home.remainingPersonal}
            examIds={home.examIds}
            checklistProgress={home.checklistProgress}
            commands={home.eventCommands}
            columns={columns}
            locale={home.locale}
            displayZone={home.displayZone}
            uses24HourClock={home.uses24HourClock}
          />
          {home.nextDay !== undefined ? (
            <HomeNowStageNextDay
              nextDay={home.nextDay}
              hadClassesToday={home.counts.classes > 0}
              now={home.now}
              locale={home.locale}
              displayZone={home.displayZone}
              uses24HourClock={home.uses24HourClock}
              onOpenDay={home.openCalendar}
            />
          ) : (
            <HomeNowStageHoliday
              message={holidayMessage}
              updatedText={
                home.freshAt === undefined
                  ? undefined
                  : freshText(t, home, home.freshAt)
              }
            />
          )}
          {tasks}
          {home.finished.length > 0 ? (
            <View style={[styles.eveningEarlier, homeCanvasBleed]}>
              <HomeEarlierDisclosure
                finished={home.finished}
                expanded={showEveningEarlier}
                onToggle={() => setShowEveningEarlier((shown) => !shown)}
                examIds={home.examIds}
                checklistProgress={home.checklistProgress}
                commands={home.eventCommands}
                columns={columns}
                locale={home.locale}
                displayZone={home.displayZone}
                uses24HourClock={home.uses24HourClock}
                withTopSeparator
              />
            </View>
          ) : null}
        </>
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
  header: { gap: Spacing.one, marginBottom: Spacing.four },
  eveningEarlier: { marginTop: PageRhythm.sectionGap },
})
