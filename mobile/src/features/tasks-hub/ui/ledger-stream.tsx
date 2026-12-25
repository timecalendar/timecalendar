import { type ReactElement, useState } from "react"
import { useTranslation } from "react-i18next"
import {
  Platform,
  SectionList,
  type SectionListProps,
  StyleSheet,
  View,
} from "react-native"

import { SegmentedControl } from "@/components/chrome"
import {
  haptics,
  listRowPosition,
  ListRow,
  ListRowPositionContext,
  ListSection,
  ListSectionHeader,
  ThemedText,
} from "@/design"
import { eventKey } from "@/features/calendar/data"
import { isWholeSeries } from "@/features/personal-events/data"
import type {
  HubTask,
  LostExam,
  TasksHub,
  TaskWithoutClass,
  UpcomingExam,
} from "@/features/tasks-hub/data"
import { ListGeometry, PageRhythm } from "@/theme"

import {
  buildDeadlineStream,
  type StreamFilter,
  type StreamState,
  streamState,
} from "./deadline-stream"
import {
  LedgerAddRow,
  LedgerDismissedExamRow,
  LedgerExamRow,
  LedgerExamWithoutClassRow,
  type LedgerFormat,
  LedgerTaskRow,
  LedgerTaskWithoutClassRow,
} from "./ledger-rows"

// The hub body, in the page's one scroll view, so the iOS large title keeps
// following it. Loading and State D take the place of the stream. Otherwise:
// optional filter, then Upcoming exams in its own card (distinct from tasks so
// checkboxes can actually reach zero), the exams whose class is gone, then each
// non-empty task bucket card, the tasks without a class, then the folded
// Completed row, then State B's one-line exam fact.
//
// The cards that hold tasks have no upper size, so their rows are those of the
// list and only the ones near the screen are made. The rest stands before and
// after them.

/** One card: what stands above it, and its rows. */
interface LedgerCard {
  key: string
  header: ReactElement | null
  data: ReactElement[]
}

/** What the first image draws of the list: more than a phone shows. The title and
 * the gap of a card count too. */
const FIRST_CELLS = 24

export type TaskWithItem = Pick<HubTask, "item">

/** The id of an old task can be any text. The prefix keeps it apart from the other
 * rows of a card, and from "header" and "footer", which the list uses for itself. */
const taskRowKey = ({ item }: TaskWithItem) => `task:${item.uuid}`

export interface LedgerStreamProps {
  /** How the page scrolls. */
  scroll: Partial<SectionListProps<ReactElement, LedgerCard>>
  /** What the page says above everything else. */
  notice: ReactElement | null
  /** What stands in place of the stream: loading, or nothing to show. */
  status: ReactElement | null
  hub: Pick<
    TasksHub,
    "ready" | "groups" | "exams" | "dismissedExams" | "now" | "zone"
  >
  examsWithoutClass: readonly LostExam[]
  format: LedgerFormat
  onToggle: (task: TaskWithItem) => void
  onDelete: (task: TaskWithItem) => void
  /** Changes a task without a class, or attaches it to one. */
  onEdit: (task: TaskWithoutClass) => void
  onDismissExam?: ((exam: UpcomingExam) => void) | undefined
  onRestoreExam?: ((exam: UpcomingExam) => void) | undefined
  onRemoveExam: (exam: LostExam) => void
  onAdd: () => void
}

export function LedgerStream({
  scroll,
  notice,
  status,
  hub,
  examsWithoutClass,
  format,
  onToggle,
  onDelete,
  onEdit,
  onDismissExam,
  onRestoreExam,
  onRemoveExam,
  onAdd,
}: LedgerStreamProps) {
  const { t } = useTranslation()
  const [selectedFilter, setSelectedFilter] = useState<StreamFilter>("all")
  const [showCompleted, setShowCompleted] = useState(false)
  const [showAllOverdue, setShowAllOverdue] = useState(false)
  const { groups, exams } = hub
  const state = streamState(groups, exams, examsWithoutClass)
  // A filter left on Tasks or Exams never outlives the control showing it.
  const filter = state.showFilter ? selectedFilter : "all"
  const stream = buildDeadlineStream({
    groups,
    exams,
    examsWithoutClass,
    now: hub.now,
    zone: hub.zone,
    filter,
    showAllOverdue,
  })

  const renderTask = (task: HubTask, overdue: boolean) => (
    <LedgerTaskRow
      key={taskRowKey(task)}
      task={task}
      overdue={overdue}
      onToggle={() => onToggle(task)}
      onDelete={() => onDelete(task)}
      {...format}
    />
  )

  const taskCards = stream.sections.map((section): LedgerCard => ({
    key: section.key,
    header: (
      <SectionHeader
        title={t(`tasksHub.bucket.${section.key}`)}
        count={section.count}
        testID={`tasks-hub-bucket-${section.key}`}
      />
    ),
    data: [
      ...section.tasks.map((task) =>
        renderTask(task, section.key === "overdue"),
      ),
      ...(section.collapsible
        ? [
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
              onPress={() => {
                haptics.selection()
                setShowAllOverdue((shown) => !shown)
              }}
              testID="tasks-hub-overdue-toggle"
            />,
          ]
        : []),
    ],
  }))

  const withoutClassCard: LedgerCard = {
    key: "without-class",
    header: (
      <SectionHeader
        title={t("tasksHub.withoutClass.title")}
        count={stream.withoutClass.length}
        testID="tasks-hub-without-class"
      />
    ),
    data: stream.withoutClass.map((task) => (
      <LedgerTaskWithoutClassRow
        key={taskRowKey(task)}
        task={task}
        onToggle={() => onToggle(task)}
        onDelete={() => onDelete(task)}
        onEdit={() => onEdit(task)}
        {...format}
      />
    )),
  }

  const completedCard: LedgerCard = {
    key: "completed",
    header: null,
    data: [
      <ListRow
        key="completed-toggle"
        label={t("tasksHub.completed.title")}
        value={String(stream.completed.length)}
        expanded={showCompleted}
        hint={t("tasksHub.completed.hint")}
        onPress={() => setShowCompleted((shown) => !shown)}
        testID="tasks-hub-completed-toggle"
      />,
      ...(showCompleted
        ? stream.completed.map((task) => renderTask(task, false))
        : []),
    ],
  }

  return (
    <SectionList<ReactElement, LedgerCard>
      {...scroll}
      sections={
        status === null
          ? [
              ...taskCards,
              ...(stream.withoutClass.length > 0 ? [withoutClassCard] : []),
              ...(stream.completed.length > 0 ? [completedCard] : []),
            ]
          : []
      }
      keyExtractor={(row) => String(row.key)}
      stickySectionHeadersEnabled={false}
      initialNumToRender={FIRST_CELLS}
      renderSectionHeader={({ section }) => section.header}
      renderItem={({ item, index, section }) => (
        <ListRowPositionContext.Provider
          value={listRowPosition(index, section.data.length)}
        >
          {item}
        </ListRowPositionContext.Provider>
      )}
      renderSectionFooter={() => <View style={styles.cardGap} />}
      ListHeaderComponentStyle={styles.header}
      ListHeaderComponent={
        <>
          {notice}
          {status ?? (
            <>
              {state.showFilter ? (
                <LedgerFilter
                  filter={filter}
                  tasks={groups.openCount}
                  exams={exams.length + examsWithoutClass.length}
                  onChange={setSelectedFilter}
                />
              ) : null}

              <ExamsSection
                exams={stream.exams}
                onDismissExam={onDismissExam}
                format={format}
              />
              <ExamsWithoutClassSection
                exams={stream.examsWithoutClass}
                onRemove={onRemoveExam}
                format={format}
              />
              {filter === "exams" ? null : (
                <NoOpenTasks state={state} onAdd={onAdd} />
              )}
            </>
          )}
        </>
      }
      ListFooterComponent={
        <>
          <IgnoredExamsSection
            exams={hub.ready ? (hub.dismissedExams ?? []) : []}
            onRestore={onRestoreExam}
            format={format}
          />
          {status === null ? <NoExamsFootnote state={state} /> : null}
        </>
      }
    />
  )
}

function SectionHeader({
  title,
  count,
  testID,
}: {
  title: string
  count: number
  testID: string
}) {
  const { t } = useTranslation()
  return (
    <View style={styles.sectionHeader}>
      <ListSectionHeader
        title={title}
        style={styles.sectionTitle}
        testID={`${testID}-title`}
      />
      <ThemedText
        type="footnote"
        tone="secondary"
        accessibilityLabel={t("tasksHub.section.count", { count })}
        style={styles.sectionCount}
        testID={`${testID}-count`}
      >
        {String(count)}
      </ThemedText>
    </View>
  )
}

export function ExamsWithoutClassSection({
  exams,
  onRemove,
  format,
}: {
  exams: readonly LostExam[]
  onRemove: (exam: LostExam) => void
  format: LedgerFormat
}) {
  const { t } = useTranslation()
  if (exams.length === 0) return null
  return (
    <View testID="tasks-hub-exams-without-class">
      <SectionHeader
        title={t("tasksHub.examsWithoutClass.title")}
        count={exams.length}
        testID="tasks-hub-exams-without-class"
      />
      <ListSection
        footer={t("tasksHub.examsWithoutClass.footer")}
        testID="tasks-hub-exams-without-class-card"
      >
        {exams.map((exam) => (
          <LedgerExamWithoutClassRow
            key={exam.key}
            exam={exam}
            onRemove={() => onRemove(exam)}
            {...format}
          />
        ))}
      </ListSection>
    </View>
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
  if (exams.length === 0) return null
  return (
    <View testID="tasks-hub-exams">
      <SectionHeader
        title={t("home.exams.title")}
        count={exams.length}
        testID="tasks-hub-exams"
      />
      <ListSection testID="tasks-hub-exams-card">
        {exams.map((exam) => (
          <LedgerExamRow
            key={`exam-${eventKey(exam.event.identity)}`}
            exam={exam}
            onDismiss={
              onDismissExam === undefined || isWholeSeries(exam.event)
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

function NoOpenTasks({
  state,
  onAdd,
}: {
  state: StreamState
  onAdd: () => void
}) {
  const { t } = useTranslation()
  // State C: exams exist, no tasks yet. Add a task stays in its own Tasks card.
  if (!state.hasTasks) {
    return (
      <View testID="tasks-hub-empty-tasks">
        <ListSectionHeader
          title={t("home.tasks.sectionTitle")}
          testID="tasks-hub-empty-tasks-title"
        />
        <ListSection testID="tasks-hub-empty-tasks-card">
          <LedgerAddRow key="add" onPress={onAdd} />
        </ListSection>
      </View>
    )
  }
  // State C′: every task ticked.
  return state.allDone ? (
    <ThemedText tone="secondary" style={styles.note} testID="tasks-hub-no-open">
      {t("tasksHub.noOpen")}
    </ThemedText>
  ) : null
}

function IgnoredExamsSection({
  exams,
  onRestore,
  format,
}: {
  exams: readonly UpcomingExam[]
  onRestore: ((exam: UpcomingExam) => void) | undefined
  format: LedgerFormat
}) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  if (exams.length === 0 || onRestore === undefined) return null
  return (
    <ListSection testID="tasks-hub-ignored-exams">
      <ListRow
        key="ignored-exams-toggle"
        label={t("tasksHub.ignoredExams.title")}
        value={String(exams.length)}
        expanded={open}
        hint={t("tasksHub.ignoredExams.hint")}
        onPress={() => setOpen((shown) => !shown)}
        testID="tasks-hub-ignored-exams-toggle"
      />
      {open
        ? exams.map((exam) => (
            <LedgerDismissedExamRow
              key={eventKey(exam.event.identity)}
              exam={exam}
              onRestore={() => onRestore(exam)}
              {...format}
            />
          ))
        : null}
    </ListSection>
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
  // Lets the loading and empty blocks take the height of the page.
  header: { flexGrow: 1 },
  cardGap: { height: PageRhythm.sectionGap },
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
