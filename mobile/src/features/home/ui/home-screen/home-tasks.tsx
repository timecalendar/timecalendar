import { useEffect, useState } from "react"
import { useTranslation } from "react-i18next"
import { Platform, Pressable, StyleSheet, View } from "react-native"

import {
  haptics,
  Icon,
  ListCell,
  ListRow,
  ListSection,
  ThemedText,
} from "@/design"
import { eventKey } from "@/features/calendar/data"
import type { TaskUndo } from "@/features/event-checklists/data"
import {
  type HubTask,
  type TaskBucketKey,
  type TasksHub,
  useTaskActions,
} from "@/features/tasks-hub/data"
import { LedgerExamRow, LedgerTaskRow } from "@/features/tasks-hub/ui"
import {
  IconSize,
  ListGeometry,
  MinTouchTarget,
  Spacing,
  StateOpacity,
  useTheme,
} from "@/theme"

import { HomeSectionHeader } from "./home-section"

// How many open tasks & upcoming exams Home previews before "See all" takes over.
const MAX_HOME_TASKS = 3
const MAX_HOME_EXAMS = 2
// Home lists what is due this week; later tasks wait in the hub.
const HOME_BUCKETS: readonly TaskBucketKey[] = ["overdue", "today", "thisWeek"]
const UNDO_TIMEOUT_MS = 5000
const LEADING_GLYPH_WIDTH =
  Platform.OS === "ios" ? IconSize.large : ListGeometry.android.leadingIcon
const ROW_PADDING_VERTICAL =
  Platform.OS === "ios"
    ? ListGeometry.ios.rowPaddingVertical
    : ListGeometry.android.rowPaddingVertical

type UndoneItem = Pick<HubTask["item"], "uuid">

export type HomeTaskUndo =
  | { kind: "completed"; item: UndoneItem }
  | { kind: "deleted"; item: UndoneItem; edits: TaskUndo }

/**
 * Ticking or deleting a task from Home, with the hub's Undo. The screen owns
 * the state so its banner floats above the page.
 */
export function useHomeTaskUndo() {
  const { setChecked, removeTask, undoEdit } = useTaskActions()
  const [undo, setUndo] = useState<HomeTaskUndo | null>(null)

  useEffect(() => {
    if (undo === null) return
    const timer = setTimeout(() => setUndo(null), UNDO_TIMEOUT_MS)
    return () => clearTimeout(timer)
  }, [undo])

  const toggle = async (task: HubTask) => {
    const next = !task.item.isChecked
    haptics.selection()
    const ok = await setChecked(task.item.uuid, next)
    if (!ok) {
      haptics.error()
      return
    }
    setUndo(next ? { kind: "completed", item: task.item } : null)
  }

  const remove = async (task: HubTask) => {
    haptics.impactMedium()
    const edits = await removeTask(task.item.uuid)
    if (!edits) {
      haptics.error()
      return
    }
    setUndo({ kind: "deleted", item: task.item, edits })
  }

  const undoLast = () => {
    if (undo === null) return
    if (undo.kind === "completed") void setChecked(undo.item.uuid, false)
    else void undoEdit(undo.edits)
    setUndo(null)
  }

  return { undo, toggle, remove, undoLast }
}

export type HomeTasksProps = {
  hub: TasksHub
  locale: "fr" | "en"
  uses24HourClock: boolean | null
  unreadActivityCount: number
  onToggle: (task: HubTask) => void
  onDelete: (task: HubTask) => void
  onOpenTasks: () => void
  onAddTask: () => void
  onOpenActivity: () => void
}

/**
 * Harmonized grouped sections on Home, matching Event Details & Tasks Hub:
 * 1. Upcoming exams (separate card with graduation-cap rows, omitted when none)
 * 2. Tasks (pure completable checklist card with event-colored check rings +
 *    compact brand-accent "Add a task" row, clearing cleanly when empty)
 * 3. Optional unread timetable updates row when changes arrived.
 */
export function HomeTasks({
  hub,
  locale,
  uses24HourClock,
  unreadActivityCount,
  onToggle,
  onDelete,
  onOpenTasks,
  onAddTask,
  onOpenActivity,
}: HomeTasksProps) {
  const { t } = useTranslation()
  const theme = useTheme()
  const format = { now: hub.now, locale, zone: hub.zone, uses24HourClock }

  const exams = hub.exams.slice(0, MAX_HOME_EXAMS)
  const tasks = HOME_BUCKETS.flatMap(
    (key) =>
      hub.groups.open
        .find((bucket) => bucket.key === key)
        ?.tasks.map((task) => ({ task, overdue: key === "overdue" })) ?? [],
  ).slice(0, MAX_HOME_TASKS)

  const hasExams = hub.ready && exams.length > 0

  return (
    <>
      {hasExams ? (
        <View testID="home-exams">
          <HomeSectionHeader
            testID="home-exams-title"
            title={t("home.exams.title")}
            flush
            action={{
              label: t("home.tasks.seeAll"),
              accessibilityLabel: t("home.tasks.seeAllLabel"),
              hint: t("tasksHub.summary.hint"),
              onPress: onOpenTasks,
              testID: "home-exams-see-all",
            }}
          />
          <ListSection testID="home-exams-list" style={styles.section}>
            {exams.map((exam) => (
              <LedgerExamRow
                key={`exam-${eventKey(exam.event.identity)}`}
                exam={exam}
                {...format}
              />
            ))}
          </ListSection>
        </View>
      ) : null}

      <View testID="home-tasks">
        <HomeSectionHeader
          testID="home-tasks-title"
          title={t("home.tasks.sectionTitle")}
          flush={!hasExams}
          action={{
            label: t("home.tasks.seeAll"),
            accessibilityLabel: t("home.tasks.seeAllLabel"),
            hint: t("tasksHub.summary.hint"),
            onPress: onOpenTasks,
            testID: "home-tasks-see-all",
          }}
        />
        {!hub.ready ? null : (
          <ListSection testID="home-tasks-list" style={styles.section}>
            {tasks.length === 0 ? (
              <ListCell key="empty" testID="home-tasks-none">
                <View style={styles.emptyWrap}>
                  <ThemedText type="label">
                    {t("home.tasks.emptyTitle")}
                  </ThemedText>
                  <ThemedText type="footnote" tone="secondary">
                    {t("home.tasks.emptyCaption")}
                  </ThemedText>
                </View>
              </ListCell>
            ) : null}
            {tasks.map(({ task, overdue }) => (
              <LedgerTaskRow
                key={task.item.uuid}
                task={task}
                overdue={overdue}
                onToggle={() => onToggle(task)}
                onDelete={() => onDelete(task)}
                {...format}
              />
            ))}
            <ListCell
              key="add-task"
              testID="home-tasks-add-cell"
              leadingWidth={LEADING_GLYPH_WIDTH}
              padded={false}
            >
              <Pressable
                testID="home-tasks-add"
                accessibilityRole="button"
                accessibilityLabel={t("home.tasks.addTask")}
                onPress={onAddTask}
                android_ripple={
                  Platform.OS === "ios"
                    ? undefined
                    : { color: theme.ripple, foreground: true }
                }
                style={({ pressed }) => [
                  styles.addRow,
                  pressed && Platform.OS === "ios" ? styles.pressed : null,
                ]}
              >
                <View style={styles.addGlyphWrap}>
                  <Icon
                    ios="plus"
                    android="add"
                    size={IconSize.medium + Spacing.half}
                    color={theme.actionText}
                    scaling="fixed"
                  />
                </View>
                <View style={styles.addLabelWrap}>
                  <ThemedText type="label" tone="action">
                    {t("home.tasks.addTask")}
                  </ThemedText>
                </View>
              </Pressable>
            </ListCell>
          </ListSection>
        )}
      </View>

      {unreadActivityCount > 0 ? (
        <View style={styles.activityWrap}>
          <ListSection testID="home-activity-card" style={styles.section}>
            <ListRow
              key="activity-unread"
              testID="home-activity-unread"
              label={t("home.activity.unread", {
                count: unreadActivityCount,
              })}
              value={t("home.activity.view")}
              hint={t("home.activity.hint")}
              leading={{
                element: (
                  <Icon
                    ios="bell.badge"
                    android="notifications"
                    size={IconSize.medium}
                    color={theme.actionText}
                    scaling="fixed"
                  />
                ),
                width: IconSize.large,
              }}
              trailing="chevron"
              onPress={onOpenActivity}
            />
          </ListSection>
        </View>
      ) : null}
    </>
  )
}

const styles = StyleSheet.create({
  section: { marginBottom: 0 },
  emptyWrap: {
    gap: Spacing.half,
    paddingVertical: Spacing.half,
  },
  addRow: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: MinTouchTarget,
    gap: ListGeometry.leadingGap,
    paddingHorizontal: ListGeometry.rowPaddingHorizontal,
    paddingVertical: ROW_PADDING_VERTICAL,
  },
  addGlyphWrap: {
    width: LEADING_GLYPH_WIDTH,
    alignItems: "center",
    justifyContent: "center",
  },
  addLabelWrap: { flex: 1 },
  pressed: { opacity: StateOpacity.pressed },
  activityWrap: {
    marginTop: Spacing.three + Spacing.half,
  },
})
