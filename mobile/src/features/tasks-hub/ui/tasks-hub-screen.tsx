import { router, Stack } from "expo-router"
import { useEffect, useState } from "react"
import { useTranslation } from "react-i18next"
import { Platform, ScrollView, StyleSheet } from "react-native"

import { FloatingAction, useHeaderActions } from "@/components/chrome"
import {
  ErrorNotice,
  haptics,
  headerScrollProps,
  ListRow,
  ListSection,
  RootPage,
  StatusView,
  UndoBanner,
} from "@/design"
import { resolveLocale } from "@/features/calendar/data"
import {
  type HubTask,
  useTaskActions,
  useTasksHub,
} from "@/features/tasks-hub/data"
import { useUses24HourClock } from "@/hooks/use-uses-24-hour-clock"
import { Layout, Spacing } from "@/theme"

import { ExamStrip } from "./exam-strip"
import { overdueWindow } from "./overdue-window"
import { TaskRow } from "./task-row"

// The Tasks & exams hub: the exam countdown strip on top, then every open
// checklist item across the user's classes grouped by when the class happens
// (Overdue / Today / This week / Later), then a collapsible Completed card.
// Overdue reads most recent first and shows only its latest few tasks, so a
// backlog from past semesters never pushes Today off screen.
// Ticking a task moves it to Completed and offers Undo for a few seconds.

export const UNDO_TIMEOUT_MS = 5000

const addIcon = { ios: "plus", android: "add" } as const

export function TasksHubScreen() {
  const { t, i18n } = useTranslation()
  const locale = resolveLocale(i18n.language)
  const uses24HourClock = useUses24HourClock()
  const hub = useTasksHub()
  const { setChecked, failed } = useTaskActions()
  const [showCompleted, setShowCompleted] = useState(false)
  const [showAllOverdue, setShowAllOverdue] = useState(false)
  const [justCompleted, setJustCompleted] = useState<string | null>(null)

  useEffect(() => {
    if (justCompleted === null) return
    const timer = setTimeout(() => setJustCompleted(null), UNDO_TIMEOUT_MS)
    return () => clearTimeout(timer)
  }, [justCompleted])

  const openAdd = () => router.push("/task-add")
  const headerActions = useHeaderActions({
    right: [
      {
        icon: addIcon,
        accessibilityLabel: t("tasksHub.add"),
        testID: "tasks-hub-add",
        platform: "ios",
        onPress: openAdd,
      },
    ],
  })

  const toggle = async (task: HubTask) => {
    const next = !task.item.isChecked
    haptics.selection()
    const ok = await setChecked(task.item.uuid, next)
    if (!ok) {
      haptics.error()
      return
    }
    setJustCompleted(next ? task.item.uuid : null)
  }

  const undo = () => {
    if (justCompleted === null) return
    haptics.selection()
    void setChecked(justCompleted, false)
    setJustCompleted(null)
  }

  const { groups } = hub
  const hasTasks = groups.openCount > 0 || groups.completed.length > 0

  const renderTask = (task: HubTask) => (
    <TaskRow
      key={task.item.uuid}
      task={task}
      now={hub.now}
      locale={locale}
      zone={hub.zone}
      uses24HourClock={uses24HourClock}
      onToggle={() => void toggle(task)}
    />
  )

  return (
    <>
      <Stack.Screen
        options={{ title: t("tasksHub.title"), ...headerActions }}
      />
      <RootPage
        surface="grouped"
        scrollsUnderHeader
        testID="tasks-hub-layout-owner"
        lane="standard"
      >
        {({ laneStyle }) => (
          <>
            <ScrollView
              {...headerScrollProps(true)}
              testID="tasks-hub-scroll"
              contentContainerStyle={[
                laneStyle,
                styles.content,
                Platform.OS === "android" && styles.fabClearance,
              ]}
            >
              {failed ? (
                <ErrorNotice
                  message={t("tasksHub.error.write")}
                  style={styles.notice}
                  testID="tasks-hub-error"
                />
              ) : null}

              {!hub.ready ? (
                <StatusView
                  kind="loading"
                  presentation="section"
                  title={t("tasksHub.loading")}
                  testID="tasks-hub-loading"
                />
              ) : (
                <>
                  <ExamStrip
                    exams={hub.exams}
                    locale={locale}
                    zone={hub.zone}
                    uses24HourClock={uses24HourClock}
                  />

                  {!hasTasks ? (
                    <StatusView
                      kind="empty"
                      presentation="section"
                      symbol={{ ios: "checklist", android: "check_circle" }}
                      title={t("tasksHub.empty.title")}
                      caption={t("tasksHub.empty.caption")}
                      action={{
                        label: t("tasksHub.add"),
                        onPress: openAdd,
                        testID: "tasks-hub-empty-add",
                      }}
                      testID="tasks-hub-empty"
                    />
                  ) : groups.openCount === 0 ? (
                    <StatusView
                      kind="empty"
                      presentation="section"
                      symbol={{
                        ios: "checkmark.seal.fill",
                        android: "check_circle",
                      }}
                      title={t("tasksHub.allDone.title")}
                      caption={t("tasksHub.allDone.caption")}
                      testID="tasks-hub-all-done"
                    />
                  ) : (
                    groups.open.map((bucket) => {
                      if (bucket.key !== "overdue") {
                        return (
                          <ListSection
                            key={bucket.key}
                            title={t(`tasksHub.bucket.${bucket.key}`)}
                            testID={`tasks-hub-bucket-${bucket.key}`}
                          >
                            {bucket.tasks.map(renderTask)}
                          </ListSection>
                        )
                      }
                      const overdue = overdueWindow(
                        bucket.tasks,
                        showAllOverdue,
                      )
                      return (
                        <ListSection
                          key={bucket.key}
                          title={t("tasksHub.bucket.overdue")}
                          testID="tasks-hub-bucket-overdue"
                        >
                          {overdue.shown.map(renderTask)}
                          {overdue.collapsible ? (
                            <ListRow
                              key="overdue-toggle"
                              label={
                                showAllOverdue
                                  ? t("tasksHub.overdue.showFewer")
                                  : t("tasksHub.overdue.showMore", {
                                      count: overdue.hiddenCount,
                                    })
                              }
                              expanded={showAllOverdue}
                              hint={t("tasksHub.overdue.hint")}
                              onPress={() => {
                                haptics.selection()
                                setShowAllOverdue((shown) => !shown)
                              }}
                              testID="tasks-hub-overdue-toggle"
                            />
                          ) : null}
                        </ListSection>
                      )
                    })
                  )}

                  {groups.completed.length > 0 ? (
                    <ListSection testID="tasks-hub-completed">
                      <ListRow
                        key="completed-toggle"
                        label={t("tasksHub.completed.title")}
                        value={String(groups.completed.length)}
                        expanded={showCompleted}
                        hint={t("tasksHub.completed.hint")}
                        onPress={() => setShowCompleted((shown) => !shown)}
                        testID="tasks-hub-completed-toggle"
                      />
                      {showCompleted ? groups.completed.map(renderTask) : null}
                    </ListSection>
                  ) : null}
                </>
              )}
            </ScrollView>
            {/* The Undo banner and the Android FAB share the bottom edge:
            the FAB steps aside while Undo is on screen so Undo stays tappable. */}
            {justCompleted === null ? (
              <FloatingAction
                icon={addIcon}
                label={t("tasksHub.add")}
                testID="tasks-hub-add"
                onPress={openAdd}
              />
            ) : null}
            {justCompleted === null ? null : (
              <UndoBanner
                key={justCompleted}
                message={t("tasksHub.undo.message")}
                action={{ label: t("tasksHub.undo.action"), onPress: undo }}
                testID="tasks-hub-undo"
              />
            )}
          </>
        )}
      </RootPage>
    </>
  )
}

const styles = StyleSheet.create({
  content: {
    flexGrow: 1,
    paddingVertical: Spacing.four,
  },
  notice: { marginBottom: Spacing.three },
  fabClearance: { paddingBottom: Layout.fabClearance },
})
