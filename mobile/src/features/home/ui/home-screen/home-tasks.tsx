import { useEffect, useState } from "react"
import { useTranslation } from "react-i18next"
import { StyleSheet, View } from "react-native"

import {
  haptics,
  ListPlainContext,
  ListSection,
  ThemedText,
} from "@/design"
import {
  type HubTask,
  type TaskBucketKey,
  useTaskActions,
  useTasksHub,
} from "@/features/tasks-hub/data"
import { LedgerExamRow, LedgerTaskRow } from "@/features/tasks-hub/ui"
import { ListGeometry, Spacing } from "@/theme"

import { homeCanvasBleed, HomeSectionHeader } from "./home-section"

// How many open tasks Home lists before "See all" takes over.
const MAX_HOME_TASKS = 3
// Home lists what is due this week; later tasks wait in the hub.
const HOME_BUCKETS: readonly TaskBucketKey[] = ["overdue", "today", "thisWeek"]
const UNDO_TIMEOUT_MS = 5000

export type HomeTaskUndo = {
  kind: "completed" | "deleted"
  item: HubTask["item"]
}

/**
 * Ticking or deleting a task from Home, with the hub's Undo. The screen owns
 * the state so its banner floats above the page (and the Android FAB steps
 * aside while it shows).
 */
export function useHomeTaskUndo() {
  const { setChecked, removeTask, restoreTask } = useTaskActions()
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
    const ok = await removeTask(task.item.uuid)
    if (!ok) {
      haptics.error()
      return
    }
    setUndo({ kind: "deleted", item: task.item })
  }

  const undoLast = () => {
    if (undo === null) return
    if (undo.kind === "completed") void setChecked(undo.item.uuid, false)
    else void restoreTask(undo.item)
    setUndo(null)
  }

  return { undo, toggle, remove, undoLast }
}

export type HomeTasksProps = {
  locale: "fr" | "en"
  uses24HourClock: boolean | null
  onToggle: (task: HubTask) => void
  onDelete: (task: HubTask) => void
  onOpenTasks: () => void
}

// Tasks & exams on the canvas under today: the next exam with its countdown,
// then this week's open tasks (overdue first), each ticked right here. With
// nothing due it is one quiet line, so a calm week stays calm.
export function HomeTasks({
  locale,
  uses24HourClock,
  onToggle,
  onDelete,
  onOpenTasks,
}: HomeTasksProps) {
  const { t } = useTranslation()
  const hub = useTasksHub()
  const format = { now: hub.now, locale, zone: hub.zone, uses24HourClock }
  const tasks = HOME_BUCKETS.flatMap(
    (key) =>
      hub.groups.open
        .find((bucket) => bucket.key === key)
        ?.tasks.map((task) => ({ task, overdue: key === "overdue" })) ?? [],
  ).slice(0, MAX_HOME_TASKS)
  const exam = hub.summary.nextExam
  const quiet = exam === undefined && tasks.length === 0

  return (
    <View testID="home-tasks" style={homeCanvasBleed}>
      <HomeSectionHeader
        testID="home-tasks-title"
        title={t("home.tasks.title")}
        action={{
          label: t("home.tasks.seeAll"),
          accessibilityLabel: t("home.tasks.seeAllLabel"),
          hint: t("tasksHub.summary.hint"),
          onPress: onOpenTasks,
          testID: "home-tasks-see-all",
        }}
      />
      {!hub.ready ? null : quiet ? (
        <ThemedText
          testID="home-tasks-none"
          type="callout"
          tone="secondary"
          style={styles.none}
        >
          {t("home.tasks.nothingDue")}
        </ThemedText>
      ) : (
        <ListPlainContext.Provider value>
          <ListSection testID="home-tasks-list" style={styles.list}>
            {exam === undefined ? null : (
              <LedgerExamRow
                key={`exam-${exam.event.id}`}
                exam={exam}
                {...format}
              />
            )}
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
          </ListSection>
        </ListPlainContext.Provider>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  list: { marginBottom: 0 },
  none: {
    paddingHorizontal: ListGeometry.rowPaddingHorizontal,
    paddingVertical: Spacing.one,
  },
})
