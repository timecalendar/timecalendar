import type { ReactNode } from "react"
import { useTranslation } from "react-i18next"
import {
  type AccessibilityActionEvent,
  Platform,
  Pressable,
  StyleSheet,
  View,
} from "react-native"

import { useListPalette } from "@/components/chrome"
import {
  Badge,
  Button,
  Icon,
  ListCell,
  ListRow,
  SwipeableRow,
  ThemedText,
} from "@/design"
import {
  type AppLocale,
  type CalendarEvent,
  dayKey,
  displayEventTitle,
  eventKey,
  utcDayKey,
} from "@/features/calendar/data"
import {
  eventWhen,
  type HubTask,
  joinParts,
  type LostExam,
  savedClassWhen,
  type TaskWithoutClass,
  type UpcomingExam,
} from "@/features/tasks-hub/data"
import { useColorScheme } from "@/hooks/use-color-scheme"
import {
  IconSize,
  ListGeometry,
  MinTouchTarget,
  readableClassAccent,
  Spacing,
  StateOpacity,
  useTheme,
} from "@/theme"
import { useWorkspaceLayout, useWorkspaceNavigation } from "@/workspace"

import { useCountdownText } from "./countdown-text"

// The Deadline Ledger's one row grammar, shared by tasks and exams so both
// read as one list: a leading shape names the kind (a check ring for a task, a
// graduation cap for an exam) and its color names the class; the body holds
// the title over the class or the exam details; the trailing column says when.
// Only the ring toggles; the rest of the row opens the class or the exam.

// The leading glyph, and the 44/48 pt hit target the ring sits centered in.
const GLYPH =
  Platform.OS === "ios" ? IconSize.large : ListGeometry.android.leadingIcon
const LEAD_OVERHANG = (MinTouchTarget - GLYPH) / 2
const ROW_PADDING_VERTICAL =
  Platform.OS === "ios"
    ? ListGeometry.ios.rowPaddingVertical
    : ListGeometry.android.rowPaddingVertical
// Exams within 2 days (today, tomorrow, in 2 days) get the brand accent badge;
// further-out exams stay calm in a neutral badge.
const URGENT_EXAM_MAX_DAYS = 2
const BLOCK_STUDY_ICON = {
  ios: "calendar.badge.plus",
  android: "calendar_add_on",
} as const

export interface LedgerFormat {
  now: Date
  locale: AppLocale
  zone: string
  uses24HourClock: boolean | null
}

function eventDayKey(event: CalendarEvent, zone: string): string {
  return event.allDay ? utcDayKey(event.startsAt) : dayKey(event.startsAt, zone)
}

function useRowFeedback() {
  const theme = useTheme()
  // Android presses ripple (the M3 state layer); iOS dims the pressed content.
  const android = Platform.OS === "android"
  return {
    ripple: android ? { color: theme.ripple, foreground: true } : undefined,
    pressedStyle: (pressed: boolean) =>
      pressed && !android ? styles.pressed : null,
  }
}

/** The class color (preserving hue via OKLCH accent for pastels), else outline. */
function useClassTint(color: string): string {
  const theme = useTheme()
  const scheme = useColorScheme() === "dark" ? "dark" : "light"
  return readableClassAccent(color, scheme, theme.surfaceGrouped, theme.outline)
}

function RowBody({
  title,
  subtitle,
  struck,
  trailing,
  testID,
}: {
  title: string
  subtitle: string
  struck: boolean
  trailing: ReactNode
  testID: string
}) {
  const palette = useListPalette()
  return (
    <>
      <View style={styles.text}>
        <ThemedText
          type="label"
          numberOfLines={4}
          style={
            struck
              ? [styles.struck, { color: palette.textSecondary }]
              : { color: palette.text }
          }
          testID={`${testID}-title`}
        >
          {title}
        </ThemedText>
        {subtitle.length === 0 ? null : (
          <ThemedText
            type="footnote"
            numberOfLines={3}
            style={{ color: palette.textSecondary }}
            testID={`${testID}-subtitle`}
          >
            {subtitle}
          </ThemedText>
        )}
      </View>
      {trailing}
    </>
  )
}

function CheckRing({
  item,
  label,
  tint,
  onToggle,
}: {
  item: HubTask["item"]
  label: string
  tint: string
  onToggle: () => void
}) {
  const { t } = useTranslation()
  const { ripple, pressedStyle } = useRowFeedback()
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: item.isChecked }}
      accessibilityLabel={label}
      accessibilityHint={t("tasksHub.task.hint")}
      onPress={onToggle}
      android_ripple={
        ripple && { ...ripple, borderless: true, foreground: false }
      }
      style={({ pressed }) => [styles.taskLead, pressedStyle(pressed)]}
      testID={`tasks-hub-check-${item.uuid}`}
    >
      <Icon
        ios={item.isChecked ? "checkmark.circle.fill" : "circle"}
        android={item.isChecked ? "check_circle" : "radio_button_unchecked"}
        size={GLYPH}
        color={tint}
        scaling="fixed"
        testID={`tasks-hub-check-icon-${item.uuid}`}
      />
    </Pressable>
  )
}

export interface LedgerTaskRowProps extends LedgerFormat {
  task: HubTask
  /** An overdue task shows its past day in the destructive tone. */
  overdue: boolean
  onToggle: () => void
  onDelete: () => void
}

export function LedgerTaskRow({
  task,
  overdue,
  onToggle,
  onDelete,
  now,
  locale,
  zone,
  uses24HourClock,
}: LedgerTaskRowProps) {
  const { t } = useTranslation()
  const theme = useTheme()
  const palette = useListPalette()
  const workspaceNav = useWorkspaceNavigation()
  const tint = useClassTint(task.owner.color)
  const { ripple, pressedStyle } = useRowFeedback()
  const { item, owner } = task
  const className = displayEventTitle(owner.title, t("calendar.event.noTitle"))
  const when = eventWhen(owner, now, locale, zone, uses24HourClock)
  // Today's tasks show the class time; any other bucket shows the class day.
  const whenText = when.day ?? when.time ?? t("calendar.allDay")
  const deleteLabel = t("tasksHub.task.delete")
  const id = item.uuid

  return (
    <SwipeableRow
      testID={`tasks-hub-swipe-${id}`}
      trailingActions={[
        {
          id: "delete",
          label: deleteLabel,
          icon: { ios: "trash", android: "delete" },
          tone: "destructive",
          onPress: onDelete,
        },
      ]}
    >
      <ListCell
        testID={`tasks-hub-task-${id}`}
        leadingWidth={GLYPH}
        padded={false}
      >
        <View style={styles.taskRow}>
          <CheckRing
            item={item}
            label={item.content}
            tint={tint}
            onToggle={onToggle}
          />
          <Pressable
            accessibilityRole="link"
            accessibilityLabel={t("tasksHub.task.ownerLabel", {
              owner: joinParts([className, whenText]),
            })}
            accessibilityHint={t("tasksHub.task.ownerHint")}
            accessibilityActions={[{ name: "delete", label: deleteLabel }]}
            onAccessibilityAction={(event: AccessibilityActionEvent) => {
              if (event.nativeEvent.actionName === "delete") onDelete()
            }}
            onPress={() =>
              workspaceNav.openEvent(owner.identity, {
                dayKey: eventDayKey(owner, zone),
              })
            }
            android_ripple={ripple}
            style={({ pressed }) => [styles.taskBody, pressedStyle(pressed)]}
            testID={`tasks-hub-owner-${id}`}
          >
            <RowBody
              title={item.content}
              subtitle={className}
              struck={item.isChecked}
              testID={`tasks-hub-content-${id}`}
              trailing={
                <ThemedText
                  type="footnote"
                  numberOfLines={1}
                  style={[
                    styles.trailingText,
                    {
                      color:
                        overdue && !item.isChecked
                          ? theme.destructive
                          : palette.textSecondary,
                    },
                  ]}
                  testID={`tasks-hub-when-${id}`}
                >
                  {whenText}
                </ThemedText>
              }
            />
          </Pressable>
        </View>
      </ListCell>
    </SwipeableRow>
  )
}

export interface LedgerTaskWithoutClassRowProps extends LedgerFormat {
  task: TaskWithoutClass
  onToggle: () => void
  onDelete: () => void
  /** Opens the sheet that changes the task or attaches it to a class. */
  onEdit: () => void
}

/** A task that lost its class: the class it had, and the way to another one. */
export function LedgerTaskWithoutClassRow({
  task: { item, savedClass },
  onToggle,
  onDelete,
  onEdit,
  now,
  locale,
  zone,
  uses24HourClock,
}: LedgerTaskWithoutClassRowProps) {
  const { t } = useTranslation()
  const theme = useTheme()
  const { ripple, pressedStyle } = useRowFeedback()
  const id = item.uuid
  const isBlank = item.content.trim().length === 0
  const text = isBlank ? t("tasksHub.withoutClass.noText") : item.content
  const { day, time } = savedClassWhen(
    savedClass,
    now,
    locale,
    zone,
    uses24HourClock,
  )
  const subtitle = joinParts([
    savedClass
      ? displayEventTitle(
          savedClass.title ?? undefined,
          t("calendar.event.noTitle"),
        )
      : undefined,
    day !== undefined && time !== undefined
      ? t("tasksHub.exam.dayTime", { day, time })
      : day,
  ])
  const deleteLabel = t("tasksHub.task.delete")
  const attachLabel = t("tasksHub.withoutClass.attach")

  return (
    <SwipeableRow
      testID={`tasks-hub-swipe-${id}`}
      trailingActions={[
        {
          id: "delete",
          label: deleteLabel,
          icon: { ios: "trash", android: "delete" },
          tone: "destructive",
          onPress: onDelete,
        },
      ]}
    >
      <ListCell
        testID={`tasks-hub-task-${id}`}
        leadingWidth={GLYPH}
        padded={false}
      >
        <View style={styles.taskRow}>
          <CheckRing
            item={item}
            label={text}
            tint={theme.outline}
            onToggle={onToggle}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={joinParts([text, subtitle])}
            accessibilityHint={t("tasksHub.withoutClass.hint")}
            accessibilityActions={[{ name: "delete", label: deleteLabel }]}
            onAccessibilityAction={(event: AccessibilityActionEvent) => {
              if (event.nativeEvent.actionName === "delete") onDelete()
            }}
            onPress={onEdit}
            android_ripple={ripple}
            style={({ pressed }) => [
              styles.taskBody,
              styles.taskBodyWithAction,
              pressedStyle(pressed),
            ]}
            testID={`tasks-hub-edit-${id}`}
          >
            <RowBody
              title={text}
              subtitle={subtitle}
              struck={item.isChecked}
              trailing={null}
              testID={`tasks-hub-content-${id}`}
            />
          </Pressable>
        </View>
        <View style={styles.actionRow}>
          <Button
            variant="tonal"
            size="small"
            shape="capsule"
            label={attachLabel}
            accessibilityLabel={joinParts([attachLabel, text])}
            onPress={onEdit}
            testID={`tasks-hub-attach-${id}`}
          />
        </View>
      </ListCell>
    </SwipeableRow>
  )
}

export interface LedgerExamRowProps extends LedgerFormat {
  exam: UpcomingExam
  onDismiss?: (() => void) | undefined
}

export function LedgerExamRow({
  exam: { event, countdown },
  onDismiss,
  now,
  locale,
  zone,
  uses24HourClock,
}: LedgerExamRowProps) {
  const { t } = useTranslation()
  const tint = useClassTint(event.color)
  const countdownText = useCountdownText()
  const workspaceNav = useWorkspaceNavigation()
  const { usesSplitView } = useWorkspaceLayout()
  const { ripple, pressedStyle } = useRowFeedback()
  const title = displayEventTitle(event.title, t("calendar.event.noTitle"))
  const when = eventWhen(event, now, locale, zone, uses24HourClock)
  const day = eventDayKey(event, zone)
  // "Exam, Thu 17 at 08:30, Hall C": the kind is spelled out, never carried by
  // the glyph or its color alone.
  const time = when.time ?? t("calendar.allDay")
  const subtitle = [
    t("tasksHub.exam.kind"),
    when.day === undefined
      ? time
      : t("tasksHub.exam.dayTime", { day: when.day, time }),
    event.location,
  ]
    .filter((part): part is string => part !== undefined && part.length > 0)
    .join(", ")
  const { short, spoken } = countdownText(countdown)
  const urgent =
    countdown.kind !== "days" || countdown.days <= URGENT_EXAM_MAX_DAYS
  const id = eventKey(event.identity)
  const dismissLabel = t("tasksHub.exam.dismiss")
  const blockStudyLabel = t("workspace.tasks.blockStudy")

  const cell = (
    <ListCell
      testID={`tasks-hub-exam-cell-${id}`}
      leadingWidth={GLYPH}
      padded={false}
    >
      <Pressable
        accessibilityRole="link"
        accessibilityLabel={joinParts([title, subtitle, spoken])}
        accessibilityHint={t("tasksHub.exam.hint")}
        accessibilityActions={
          onDismiss === undefined
            ? undefined
            : [{ name: "dismiss", label: dismissLabel }]
        }
        onAccessibilityAction={
          onDismiss === undefined
            ? undefined
            : (a11yEvent: AccessibilityActionEvent) => {
                if (a11yEvent.nativeEvent.actionName === "dismiss") onDismiss()
              }
        }
        onPress={() => workspaceNav.openEvent(event.identity, { dayKey: day })}
        android_ripple={ripple}
        style={({ pressed }) => [
          styles.examRow,
          usesSplitView && styles.examRowWithAction,
          pressedStyle(pressed),
        ]}
        testID={`tasks-hub-exam-${id}`}
      >
        <View style={styles.examLead}>
          <Icon
            ios="graduationcap.fill"
            android="school"
            size={GLYPH}
            color={tint}
            scaling="fixed"
            testID={`tasks-hub-exam-glyph-${id}`}
          />
        </View>
        <View style={styles.body}>
          <RowBody
            title={title}
            subtitle={subtitle}
            struck={false}
            testID={`tasks-hub-exam-${id}`}
            trailing={
              <Badge
                label={short}
                tone={urgent ? "brand" : "neutral"}
                size="small"
                accessibilityLabel={null}
                style={styles.trailingBadge}
                testID={`tasks-hub-exam-countdown-${id}`}
              />
            }
          />
        </View>
      </Pressable>
      {usesSplitView ? (
        <View style={styles.actionRow}>
          <Button
            variant="tonal"
            size="small"
            shape="capsule"
            icon={BLOCK_STUDY_ICON}
            label={blockStudyLabel}
            accessibilityLabel={joinParts([blockStudyLabel, title])}
            onPress={() =>
              workspaceNav.openPersonalEventForm({
                title,
                dayKey: day,
              })
            }
            testID={`tasks-hub-exam-block-study-${id}`}
          />
        </View>
      ) : null}
    </ListCell>
  )

  if (onDismiss === undefined) return cell

  return (
    <SwipeableRow
      testID={`tasks-hub-exam-swipe-${id}`}
      trailingActions={[
        {
          id: "dismiss",
          label: dismissLabel,
          icon: { ios: "xmark.circle", android: "close" },
          tone: "neutral",
          onPress: onDismiss,
        },
      ]}
    >
      {cell}
    </SwipeableRow>
  )
}

export interface LedgerExamWithoutClassRowProps extends LedgerFormat {
  exam: LostExam
  onRemove: () => void
}

/** A marked exam that lost its class: when it was, and nothing to open or count down. */
export function LedgerExamWithoutClassRow({
  exam: { key, savedClass },
  onRemove,
  now,
  locale,
  zone,
  uses24HourClock,
}: LedgerExamWithoutClassRowProps) {
  const { t } = useTranslation()
  const theme = useTheme()
  const title = displayEventTitle(
    savedClass.title ?? undefined,
    t("calendar.event.noTitle"),
  )
  const { day, time } = savedClassWhen(
    savedClass,
    now,
    locale,
    zone,
    uses24HourClock,
  )
  const when =
    day !== undefined && time !== undefined
      ? t("tasksHub.exam.dayTime", { day, time })
      : day

  return (
    <ListCell
      testID={`tasks-hub-lost-exam-${key}`}
      leadingWidth={GLYPH}
      padded={false}
    >
      <View accessible style={[styles.examRow, styles.examRowWithAction]}>
        <View style={styles.examLead}>
          <Icon
            ios="graduationcap.fill"
            android="school"
            size={GLYPH}
            color={theme.outline}
            scaling="fixed"
          />
        </View>
        <View style={styles.body}>
          <RowBody
            title={title}
            subtitle={t("tasksHub.examsWithoutClass.when", { when })}
            struck={false}
            trailing={null}
            testID={`tasks-hub-lost-exam-${key}`}
          />
        </View>
      </View>
      <View style={styles.actionRow}>
        <Button
          variant="tonal"
          size="small"
          shape="capsule"
          label={t("tasksHub.examsWithoutClass.remove")}
          accessibilityLabel={t("tasksHub.examsWithoutClass.removeLabel", {
            title,
          })}
          onPress={onRemove}
          testID={`tasks-hub-lost-exam-remove-${key}`}
        />
      </View>
    </ListCell>
  )
}

export interface LedgerDismissedExamRowProps extends LedgerFormat {
  exam: UpcomingExam
  onRestore: () => void
}

export function LedgerDismissedExamRow({
  exam: { event },
  onRestore,
  now,
  locale,
  zone,
  uses24HourClock,
}: LedgerDismissedExamRowProps) {
  const { t } = useTranslation()
  const title = displayEventTitle(event.title, t("calendar.event.noTitle"))
  const when = eventWhen(event, now, locale, zone, uses24HourClock)
  const subtitle = joinParts([
    when.day,
    when.time ?? t("calendar.allDay"),
    event.location,
  ])
  return (
    <ListRow
      label={title}
      subtitle={subtitle}
      value={t("tasksHub.ignoredExams.restore")}
      hint={t("tasksHub.ignoredExams.restoreHint")}
      onPress={onRestore}
      testID={`tasks-hub-restore-exam-${event.id}`}
    />
  )
}

/** State C's one inline affordance: no second empty state, just a row. */
export function LedgerAddRow({ onPress }: { onPress: () => void }) {
  const { t } = useTranslation()
  const theme = useTheme()
  return (
    <ListRow
      label={t("tasksHub.addToClass")}
      leading={{
        element: (
          <Icon
            ios="plus.circle.fill"
            android="add_circle"
            size={GLYPH}
            color={theme.primaryStrong}
            scaling="fixed"
          />
        ),
        width: GLYPH,
      }}
      onPress={onPress}
      testID="tasks-hub-add-inline"
    />
  )
}

const styles = StyleSheet.create({
  taskRow: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: MinTouchTarget,
  },
  // The check ring sits aligned with the standard 16px leading inset while its
  // 44/48pt circular hit target spans the left edge cleanly.
  taskLead: {
    width: MinTouchTarget,
    minHeight: MinTouchTarget,
    alignSelf: "stretch",
    alignItems: "center",
    justifyContent: "center",
    marginStart: ListGeometry.rowPaddingHorizontal - LEAD_OVERHANG,
    marginEnd: -LEAD_OVERHANG,
  },
  taskBody: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "stretch",
    paddingStart: ListGeometry.leadingGap,
    paddingEnd: ListGeometry.rowPaddingHorizontal,
    paddingVertical: ROW_PADDING_VERTICAL,
  },
  taskBodyWithAction: { paddingBottom: Spacing.one },
  examRow: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: MinTouchTarget,
    paddingHorizontal: ListGeometry.rowPaddingHorizontal,
    paddingVertical: ROW_PADDING_VERTICAL,
    gap: ListGeometry.leadingGap,
  },
  examRowWithAction: {
    paddingBottom: Spacing.one,
  },
  actionRow: {
    flexDirection: "row",
    paddingStart:
      ListGeometry.rowPaddingHorizontal + GLYPH + ListGeometry.leadingGap,
    paddingEnd: ListGeometry.rowPaddingHorizontal,
    paddingBottom: ROW_PADDING_VERTICAL,
  },
  examLead: {
    width: GLYPH,
    alignItems: "center",
    justifyContent: "center",
  },
  body: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "stretch",
  },
  text: { flex: 1, gap: Spacing.half },
  struck: { textDecorationLine: "line-through" },
  trailingText: { marginStart: Spacing.two, fontVariant: ["tabular-nums"] },
  trailingBadge: { alignSelf: "center", marginStart: Spacing.two },
  pressed: { opacity: StateOpacity.pressed },
})
