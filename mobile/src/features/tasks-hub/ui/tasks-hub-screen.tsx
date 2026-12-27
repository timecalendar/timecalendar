import { normalizeSubjectKey } from "@timecalendar/client-core/subjects"
import { router, Stack } from "expo-router"
import { useEffect, useState } from "react"
import { useTranslation } from "react-i18next"
import { Alert, Platform, StyleSheet } from "react-native"

import {
  FloatingAction,
  pageRoute,
  PaneHeader,
  useHeaderActions,
} from "@/components/chrome"
import {
  ErrorNotice,
  haptics,
  headerScrollProps,
  RootPage,
  StatusView,
  UndoBanner,
  usePaneContext,
} from "@/design"
import {
  displayEventTitle,
  type MarkUndo,
  resolveLocale,
  toClassShown,
  toExamTarget,
  useExamOverrideActions,
} from "@/features/calendar/data"
import type { TaskUndo } from "@/features/event-checklists/data"
import {
  type LostExam,
  type TaskWithoutClass,
  type UpcomingExam,
  useExamsWithoutClass,
  useTaskActions,
  useTasksHub,
} from "@/features/tasks-hub/data"
import { useScreenQuestion } from "@/hooks/use-screen-question"
import { useUses24HourClock } from "@/hooks/use-uses-24-hour-clock"
import { Layout, PageRhythm, useIsAccessibilityTextSize } from "@/theme"

import { useAttachedTask } from "./attached-task"
import { streamState } from "./deadline-stream"
import type { LedgerFormat } from "./ledger-rows"
import { LedgerStream, type TaskWithItem } from "./ledger-stream"

// The Tasks screen as a Deadline Ledger: ONE chronological stream of what is
// due. Open tasks and the exams of the next 30 days share the Overdue / Today /
// This week / Later buckets and one row grammar; a native segmented control
// (All, Tasks, Exams) filters the stream when both kinds exist; ticked tasks
// fold into a Completed row at the end. Overdue shows only its latest few
// tasks, so a backlog never pushes Today off screen. The tasks whose class is gone
// close the list, each with the way to attach it to another class.
//
// States: A (tasks and exams) adds the filter. B (no exams) closes on one quiet
// line. C (exams, no task) leads with the exams and one inline Add row. C′ (all
// ticked) reads "No open tasks" above the Completed row. D (nothing at all) is
// one centered empty state that neither scrolls nor bounces.

export const UNDO_TIMEOUT_MS = 5000

const addIcon = { ios: "plus", android: "add" } as const

type Undo =
  | { kind: "completed"; uuid: string }
  | { kind: "deleted" | "attached"; uuid: string; edits: TaskUndo }
  | { kind: "exam-dismissed"; id: string; edits: MarkUndo }

export type TasksHubViewProps = {
  onClose?: (() => void) | undefined
}

export function TasksHubScreen() {
  return <TasksHubView />
}

export function TasksHubView({ onClose }: TasksHubViewProps = {}) {
  const { t, i18n } = useTranslation()
  const pane = usePaneContext()
  const isPane = pane.presentation === "pane"
  const isCompanion = pane.role === "companion"
  const locale = resolveLocale(i18n.language)
  const uses24HourClock = useUses24HourClock()
  const accessibilityTextSize = useIsAccessibilityTextSize()
  const hub = useTasksHub()
  const examsWithoutClass = useExamsWithoutClass(hub.now)
  const { setChecked, removeTask, undoEdit, failed } = useTaskActions()
  const examActions = useExamOverrideActions()
  const [undo, setUndo] = useState<Undo | null>(null)
  const beginQuestion = useScreenQuestion()

  useEffect(() => {
    if (undo === null) return
    const timer = setTimeout(() => setUndo(null), UNDO_TIMEOUT_MS)
    return () => clearTimeout(timer)
  }, [undo])

  useAttachedTask(({ uuid, undo: edits }) =>
    setUndo({ kind: "attached", uuid, edits }),
  )

  const openAdd = () => router.push("/task-add")
  const openEdit = ({ item }: TaskWithoutClass) =>
    router.push({ pathname: "/task-add", params: { task: item.uuid } })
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

  const toggle = async (task: TaskWithItem) => {
    const next = !task.item.isChecked
    haptics.selection()
    const ok = await setChecked(task.item.uuid, next)
    if (!ok) {
      haptics.error()
      return
    }
    setUndo(next ? { kind: "completed", uuid: task.item.uuid } : null)
  }

  const remove = async (task: TaskWithItem) => {
    haptics.impactMedium()
    const edits = await removeTask(task.item.uuid)
    if (!edits) {
      haptics.error()
      return
    }
    setUndo({ kind: "deleted", uuid: task.item.uuid, edits })
  }

  const dismissExam = (exam: UpcomingExam) => {
    const { event, source, autoDetected } = exam
    const session = toExamTarget(event, hub.zone)
    const shown = toClassShown(event)
    const rawTitle =
      event.identity.source === "synced"
        ? (event.originalTitle ?? event.title)
        : undefined
    const applyDismiss = (edits: MarkUndo | undefined) => {
      if (!edits) {
        haptics.error()
        return
      }
      haptics.selection()
      setUndo({ kind: "exam-dismissed", id: event.id, edits })
    }

    if (source === "manual-occurrence") {
      applyDismiss(
        autoDetected === true
          ? examActions.dismissByUid(session)
          : examActions.clearByUid(session),
      )
      return
    }

    const subjectKey = normalizeSubjectKey(rawTitle)
    const count =
      subjectKey.length > 0 ? (hub.examSubjectCounts?.get(subjectKey) ?? 0) : 0
    if (rawTitle !== undefined && count > 1) {
      haptics.selection()
      const label = displayEventTitle(event.title, t("calendar.event.noTitle"))
      const question = beginQuestion()
      // An alert of iPhone stays open when the student leaves the screen.
      const answer = (dismiss: () => MarkUndo | undefined) => () => {
        if (!question.isOpen()) return
        question.close()
        applyDismiss(dismiss())
      }
      Alert.alert(
        t("tasksHub.exam.dismissScope.title"),
        t("tasksHub.exam.dismissScope.message", { title: label, count }),
        [
          {
            text: t("tasksHub.exam.dismissScope.onlyThis"),
            onPress: answer(() => examActions.dismissByUid(session)),
          },
          {
            text: t("tasksHub.exam.dismissScope.allSessions", { count }),
            onPress: answer(() =>
              source === "manual-subject" && autoDetected !== true
                ? examActions.clearBySubject(subjectKey, shown)
                : examActions.dismissBySubject(subjectKey, shown),
            ),
          },
          { text: t("common.cancel"), style: "cancel" },
        ],
        Platform.OS === "android" ? { cancelable: true } : undefined,
      )
      return
    }

    applyDismiss(examActions.dismissByUid(session))
  }

  const restoreExam = (exam: UpcomingExam) => {
    const { event, source } = exam
    const session = toExamTarget(event, hub.zone)
    // Per-row restore always targets just this session (markByUid overrides a
    // subject-wide dismissal without silently clearing the subject rule).
    const saved =
      source === "dismissed-subject"
        ? examActions.markByUid(session)
        : examActions.clearByUid(session)
    if (saved) haptics.selection()
    else haptics.error()
  }

  const removeExam = ({ key }: LostExam) => {
    const edits = examActions.removeLost(key)
    if (!edits) {
      haptics.error()
      return
    }
    haptics.selection()
    setUndo({ kind: "exam-dismissed", id: key, edits })
  }

  const undoLast = () => {
    if (undo === null) return
    haptics.selection()
    if (undo.kind === "completed") void setChecked(undo.uuid, false)
    else if (undo.kind === "exam-dismissed") examActions.undo(undo.edits)
    else void undoEdit(undo.edits)
    setUndo(null)
  }

  const dismissedExams = hub.dismissedExams ?? []
  const state = streamState(hub.groups, hub.exams, examsWithoutClass)
  // Loading and State D are one centered block between the header and the
  // bottom inset: laid out below the header (no automatic insets), no bounce,
  // no indicator. Scrolling stays on only at accessibility text sizes or when
  // ignored exams are present below the empty state.
  const locked = !hub.ready || (state.empty && dismissedExams.length === 0)
  const android = Platform.OS === "android"
  const format: LedgerFormat = {
    now: hub.now,
    locale,
    zone: hub.zone,
    uses24HourClock,
  }

  return (
    <>
      {isPane ? null : (
        <Stack.Screen
          options={{
            title: t("tasksHub.title"),
            ...pageRoute({ largeTitle: true }),
            ...headerActions,
          }}
        />
      )}
      <RootPage
        surface="grouped"
        scrollsUnderHeader={!locked && !isPane}
        testID="tasks-hub-layout-owner"
        lane="standard"
      >
        {({ laneStyle }) => (
          <>
            {isPane ? (
              <PaneHeader
                title={t("tasksHub.title")}
                actions={[
                  {
                    icon: addIcon,
                    accessibilityLabel: t("tasksHub.add"),
                    testID: "tasks-hub-pane-add",
                    onPress: openAdd,
                  },
                ]}
                onClose={onClose ?? pane.onClose}
                closeAccessibilityLabel={t("workspace.companion.close")}
                testID="tasks-hub-pane-header"
              />
            ) : null}
            <LedgerStream
              scroll={{
                ...headerScrollProps(!locked && !isPane),
                alwaysBounceVertical: !locked,
                scrollEnabled: !locked || accessibilityTextSize,
                bounces: !locked,
                overScrollMode: locked ? "never" : "auto",
                showsVerticalScrollIndicator: !locked,
                testID: "tasks-hub-scroll",
                contentContainerStyle: [
                  laneStyle,
                  locked
                    ? styles.centered
                    : isPane
                      ? styles.paneContent
                      : styles.content,
                  android && !locked && !isCompanion && styles.fabClearance,
                ],
              }}
              notice={
                failed || examActions.failed ? (
                  <ErrorNotice
                    message={t(
                      failed
                        ? "tasksHub.error.write"
                        : "eventDetails.exam.error",
                    )}
                    style={styles.notice}
                    testID="tasks-hub-error"
                  />
                ) : null
              }
              status={
                !hub.ready ? (
                  <StatusView
                    kind="loading"
                    presentation="section"
                    title={t("tasksHub.loading")}
                    testID="tasks-hub-loading"
                  />
                ) : state.empty ? (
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
                ) : null
              }
              hub={hub}
              examsWithoutClass={examsWithoutClass}
              format={format}
              onToggle={(task) => void toggle(task)}
              onDelete={(task) => void remove(task)}
              onEdit={openEdit}
              onDismissExam={dismissExam}
              onRestoreExam={restoreExam}
              onRemoveExam={removeExam}
              onAdd={openAdd}
            />
            {/* The Undo banner and the Android FAB share the bottom edge:
            the FAB steps aside while Undo is on screen so Undo stays
            tappable. State D's own button is the one Add action there. */}
            {undo === null && !locked && !isCompanion ? (
              <FloatingAction
                icon={addIcon}
                label={t("tasksHub.add")}
                testID="tasks-hub-add"
                extended
                onPress={openAdd}
              />
            ) : null}
            {undo === null ? null : (
              <UndoBanner
                key={
                  undo.kind === "exam-dismissed"
                    ? `exam-dismissed-${undo.id}`
                    : `${undo.kind}-${undo.uuid}`
                }
                message={
                  undo.kind === "completed"
                    ? t("tasksHub.undo.message")
                    : undo.kind === "deleted"
                      ? t("tasksHub.undo.deleted")
                      : undo.kind === "attached"
                        ? t("tasksHub.undo.attached")
                        : t("tasksHub.undo.examDismissed")
                }
                action={{ label: t("tasksHub.undo.action"), onPress: undoLast }}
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
    // iOS sits below its large title; Android's compact bar has none.
    paddingTop: Platform.select({
      ios: PageRhythm.contentTopLargeTitle,
      default: PageRhythm.contentTop,
    }),
    paddingBottom: PageRhythm.contentBottom,
  },
  paneContent: {
    paddingTop: PageRhythm.contentTop,
    paddingBottom: PageRhythm.contentBottom,
  },
  centered: {
    flexGrow: 1,
    justifyContent: "center",
  },
  notice: { marginBottom: PageRhythm.sectionGap },
  fabClearance: { paddingBottom: Layout.fabClearance },
})
