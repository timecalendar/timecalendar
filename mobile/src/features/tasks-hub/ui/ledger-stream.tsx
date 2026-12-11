import { type ReactElement, useState } from "react"
import { useTranslation } from "react-i18next"
import { Platform, StyleSheet, View } from "react-native"

import { SegmentedControl } from "@/components/chrome"
import {
  haptics,
  ListRow,
  ListSection,
  ListSectionHeader,
  ThemedText,
} from "@/design"
import type { HubTask, TasksHub, UpcomingExam } from "@/features/tasks-hub/data"
import { ListGeometry, PageRhythm } from "@/theme"

import {
  buildDeadlineStream,
  type StreamFilter,
  type StreamSection,
  type StreamState,
  streamState,
} from "./deadline-stream"
import {
  LedgerAddRow,
  LedgerDismissedExamRow,
  LedgerExamRow,
  type LedgerFormat,
  LedgerTaskRow,
} from "./ledger-rows"

// The hub body once there is something to show (states A, B, C, C′):
// optional filter, then Upcoming exams in its own card (distinct from tasks so
// checkboxes can actually reach zero), then each non-empty task bucket card,
// then the folded Completed row, then State B's one-line exam fact.

export interface LedgerStreamProps {
  hub: Pick<TasksHub, "groups" | "exams" | "dismissedExams" | "now" | "zone">
  format: LedgerFormat
  onToggle: (task: HubTask) => void
  onDelete: (task: HubTask) => void
  onDismissExam?: ((exam: UpcomingExam) => void) | undefined
  onRestoreExam?: ((exam: UpcomingExam) => void) | undefined
  onAdd: () => void
}

export function LedgerStream({
  hub,
  format,
  onToggle,
  onDelete,
  onDismissExam,
  onRestoreExam,
  onAdd,
}: LedgerStreamProps) {
  const { t } = useTranslation()
  const [selectedFilter, setSelectedFilter] = useState<StreamFilter>("all")
  const [showCompleted, setShowCompleted] = useState(false)
  const [showIgnoredExams, setShowIgnoredExams] = useState(false)
  const [showAllOverdue, setShowAllOverdue] = useState(false)
  const { groups, exams } = hub
  const dismissedExams = hub.dismissedExams ?? []
  const state = streamState(groups, exams)
  // A filter left on Tasks or Exams never outlives the control showing it.
  const filter = state.showFilter ? selectedFilter : "all"
  const stream = buildDeadlineStream({
    groups,
    exams,
    now: hub.now,
    zone: hub.zone,
    filter,
    showAllOverdue,
  })

  const renderTask = (task: HubTask, overdue: boolean) => (
    <LedgerTaskRow
      key={task.item.uuid}
      task={task}
      overdue={overdue}
      onToggle={() => onToggle(task)}
      onDelete={() => onDelete(task)}
      {...format}
    />
  )

  return (
    <>
      {state.showFilter ? (
        <LedgerFilter
          filter={filter}
          tasks={groups.openCount}
          exams={exams.length}
          onChange={setSelectedFilter}
        />
      ) : null}

      {stream.exams.length > 0 ? (
        <ExamsSection
          exams={stream.exams}
          onDismissExam={onDismissExam}
          format={format}
        />
      ) : null}

      {/* State C: exams exist, no tasks yet — keep Add a task in its own Tasks card. */}
      {!state.hasTasks && filter !== "exams" ? (
        <View testID="tasks-hub-empty-tasks">
          <ListSectionHeader
            title={t("home.tasks.sectionTitle")}
            testID="tasks-hub-empty-tasks-title"
          />
          <ListSection testID="tasks-hub-empty-tasks-card">
            <LedgerAddRow key="add" onPress={onAdd} />
          </ListSection>
        </View>
      ) : null}

      {/* State C′: every task ticked. */}
      {state.allDone && filter !== "exams" ? (
        <ThemedText
          tone="secondary"
          style={styles.note}
          testID="tasks-hub-no-open"
        >
          {t("tasksHub.noOpen")}
        </ThemedText>
      ) : null}

      {stream.sections.map((section) => (
        <LedgerSection
          key={section.key}
          section={section}
          showAllOverdue={showAllOverdue}
          onToggleOverdue={() => {
            haptics.selection()
            setShowAllOverdue((shown) => !shown)
          }}
          renderTask={renderTask}
        />
      ))}

      {stream.completed.length > 0 ? (
        <ListSection testID="tasks-hub-completed">
          <ListRow
            key="completed-toggle"
            label={t("tasksHub.completed.title")}
            value={String(stream.completed.length)}
            expanded={showCompleted}
            hint={t("tasksHub.completed.hint")}
            onPress={() => setShowCompleted((shown) => !shown)}
            testID="tasks-hub-completed-toggle"
          />
          {showCompleted
            ? stream.completed.map((task) => renderTask(task, false))
            : null}
        </ListSection>
      ) : null}

      {dismissedExams.length > 0 && onRestoreExam !== undefined ? (
        <ListSection testID="tasks-hub-ignored-exams">
          <ListRow
            key="ignored-exams-toggle"
            label={t("tasksHub.ignoredExams.title")}
            value={String(dismissedExams.length)}
            expanded={showIgnoredExams}
            hint={t("tasksHub.ignoredExams.hint")}
            onPress={() => setShowIgnoredExams((shown) => !shown)}
            testID="tasks-hub-ignored-exams-toggle"
          />
          {showIgnoredExams
            ? dismissedExams.map((exam) => (
                <LedgerDismissedExamRow
                  key={exam.event.id}
                  exam={exam}
                  onRestore={() => onRestoreExam(exam)}
                  {...format}
                />
              ))
            : null}
        </ListSection>
      ) : null}

      <NoExamsFootnote state={state} />
    </>
  )
}

function ExamsSection({
  exams,
  onDismissExam,
  format,
}: {
  exams: readonly UpcomingExam[]
  onDismissExam: ((exam: UpcomingExam) => void) | undefined
  format: LedgerFormat
}) {
  const { t } = useTranslation()
  return (
    <View testID="tasks-hub-exams">
      <View style={styles.sectionHeader}>
        <ListSectionHeader
          title={t("home.exams.title")}
          style={styles.sectionTitle}
          testID="tasks-hub-exams-title"
        />
        <ThemedText
          type="footnote"
          tone="secondary"
          accessibilityLabel={t("tasksHub.section.count", {
            count: exams.length,
          })}
          style={styles.sectionCount}
          testID="tasks-hub-exams-count"
        >
          {String(exams.length)}
        </ThemedText>
      </View>
      <ListSection testID="tasks-hub-exams-card">
        {exams.map((exam) => (
          <LedgerExamRow
            key={`exam-${exam.event.id}`}
            exam={exam}
            onDismiss={
              onDismissExam === undefined
                ? undefined
                : () => onDismissExam(exam)
            }
            {...format}
          />
        ))}
      </ListSection>
    </View>
  )
}

function LedgerFilter({
  filter,
  tasks,
  exams,
  onChange,
}: {
  filter: StreamFilter
  tasks: number
  exams: number
  onChange: (filter: StreamFilter) => void
}) {
  const { t } = useTranslation()
  return (
    <View style={styles.filter}>
      <SegmentedControl
        options={[
          {
            value: "all",
            label: t("tasksHub.filter.all"),
            testID: "tasks-hub-filter-all",
          },
          {
            value: "tasks",
            label: t("tasksHub.filter.tasks", { total: tasks }),
            testID: "tasks-hub-filter-tasks",
          },
          {
            value: "exams",
            label: t("tasksHub.filter.exams", { total: exams }),
            testID: "tasks-hub-filter-exams",
          },
        ]}
        selectedValue={filter}
        onValueChange={onChange}
        accessibilityLabel={t("tasksHub.filter.label")}
        testID="tasks-hub-filter"
      />
    </View>
  )
}

function LedgerSection({
  section,
  showAllOverdue,
  onToggleOverdue,
  renderTask,
}: {
  section: StreamSection
  showAllOverdue: boolean
  onToggleOverdue: () => void
  renderTask: (task: HubTask, overdue: boolean) => ReactElement
}) {
  const { t } = useTranslation()
  const id = `tasks-hub-bucket-${section.key}`
  return (
    <View testID={id}>
      <View style={styles.sectionHeader}>
        <ListSectionHeader
          title={t(`tasksHub.bucket.${section.key}`)}
          style={styles.sectionTitle}
          testID={`${id}-title`}
        />
        <ThemedText
          type="footnote"
          tone="secondary"
          accessibilityLabel={t("tasksHub.section.count", {
            count: section.count,
          })}
          style={styles.sectionCount}
          testID={`${id}-count`}
        >
          {String(section.count)}
        </ThemedText>
      </View>
      <ListSection testID={`${id}-card`}>
        {section.tasks.map((task) =>
          renderTask(task, section.key === "overdue"),
        )}
        {section.collapsible ? (
          <ListRow
            key="overdue-toggle"
            label={
              showAllOverdue
                ? t("tasksHub.overdue.showFewer")
                : t("tasksHub.overdue.showMore", {
                    count: section.hiddenCount,
                  })
            }
            expanded={showAllOverdue}
            hint={t("tasksHub.overdue.hint")}
            onPress={onToggleOverdue}
            testID="tasks-hub-overdue-toggle"
          />
        ) : null}
      </ListSection>
    </View>
  )
}

/** State B: the missing exams are one quiet fact, never their own block. */
function NoExamsFootnote({ state }: { state: StreamState }) {
  const { t } = useTranslation()
  if (state.hasExams) return null
  return (
    <ThemedText
      type="footnote"
      tone="secondary"
      style={styles.footnote}
      testID="tasks-hub-no-exams"
    >
      {t("tasksHub.empty.noExams")}
    </ThemedText>
  )
}

const styles = StyleSheet.create({
  filter: { marginBottom: PageRhythm.sectionGap },
  sectionHeader: { flexDirection: "row", alignItems: "flex-end" },
  sectionTitle: { flex: 1 },
  sectionCount: {
    paddingHorizontal: ListGeometry.rowPaddingHorizontal,
    paddingBottom: Platform.select(PageRhythm.sectionHeaderGap),
    fontVariant: ["tabular-nums"],
  },
  note: {
    paddingHorizontal: ListGeometry.rowPaddingHorizontal,
    marginBottom: PageRhythm.sectionGap,
  },
  footnote: { paddingHorizontal: ListGeometry.rowPaddingHorizontal },
})
