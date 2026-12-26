import { ACCOUNT_LIMITS } from "@timecalendar/client-core/limits"
import {
  cleanTaskText,
  validateTaskText,
} from "@timecalendar/client-core/tasks"
import { router, Stack, useLocalSearchParams } from "expo-router"
import { useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import {
  AccessibilityInfo,
  Platform,
  type ScrollViewProps,
  SectionList,
  StyleSheet,
  View,
} from "react-native"
import { KeyboardAwareScrollView } from "react-native-keyboard-controller"

import { SheetHeader } from "@/components/chrome"
import {
  ColorDot,
  ErrorNotice,
  haptics,
  headerScrollProps,
  ListCell,
  ListRow,
  listRowPosition,
  ListSection,
  ListSectionHeader,
  RootPage,
  StatusView,
  TextField,
} from "@/design"
import {
  type CalendarEvent,
  displayEventTitle,
  eventKey,
  eventUidFromParam,
  resolveLocale,
  toTaskTarget,
} from "@/features/calendar/data"
import {
  eventWhen,
  joinParts,
  useTask,
  type TaskActions,
  useTaskActions,
  useTasksHub,
} from "@/features/tasks-hub/data"
import { useUses24HourClock } from "@/hooks/use-uses-24-hour-clock"
import { ColorDotSize, Spacing } from "@/theme"

import { announceAttachedTask } from "./attached-task"
import { groupPickerDays, type PickerDay } from "./picker-days"
import { usePickedEvent } from "./use-picked-event"

// The quick-add sheet (a compose sheet, like Feedback): Cancel / title / Add in
// the native header, the task text in a grouped field, then the upcoming
// classes as a single-choice list grouped by day (Today, Tomorrow, Mon 14 Dec…).
// Adding appends the task to the chosen event's checklist through the
// event-checklists repository.
//
// Opened with `?task=<uuid>`, the same sheet changes a task that lost its class: its
// text, the class it goes to, or both.

// Holds the busy flag (state for the header spinner, ref against a double
// submit) for the duration of `work`, releasing it however `work` settles. A
// module function, not inline in the screen: the React Compiler cannot lower a
// try/finally inside a component.
async function whileSaving(
  busyRef: { current: boolean },
  setBusy: (busy: boolean) => void,
  work: () => Promise<boolean>,
): Promise<boolean> {
  busyRef.current = true
  setBusy(true)
  try {
    return await work()
  } finally {
    busyRef.current = false
    setBusy(false)
  }
}

/** Why the sheet is still there, once the student saved, or why nothing is picked. */
function failureKey(
  { failed, hasChanged }: Pick<TaskActions, "failed" | "hasChanged">,
  { isEdit, hasPickChanged }: { isEdit: boolean; hasPickChanged: boolean },
) {
  if (failed && hasChanged) return "personalEvents.scope.eventChanged"
  if (failed)
    return isEdit ? "tasksHub.error.write" : "tasksHub.quickAdd.failure"
  return hasPickChanged ? "personalEvents.changedElsewhere" : undefined
}

export function QuickAddTaskScreen() {
  const { t, i18n } = useTranslation()
  const locale = resolveLocale(i18n.language)
  const uses24HourClock = useUses24HourClock()
  const params = useLocalSearchParams<{
    eventUid?: string | string[]
    task?: string
  }>()
  const isEdit = params.task !== undefined
  const edited = useTask(params.task)
  const pinnedEventUid = eventUidFromParam(params.eventUid)
  // The preselected event stays pickable even past the picker's cap.
  const { pickerEvents, now, zone } = useTasksHub({ pinnedEventUid })
  const { event, isGone, hasChanged, pick } = usePickedEvent(
    pickerEvents,
    pinnedEventUid,
    zone,
  )
  const actions = useTaskActions()
  const { addTask, changeTask } = actions
  const failure = failureKey(actions, { isEdit, hasPickChanged: hasChanged })
  const [draft, setDraft] = useState<string>()
  const saved = edited?.content ?? ""
  const content = draft ?? saved
  const [saving, setSaving] = useState(false)
  const savingRef = useRef(false)
  /** The sheet closes: nothing more is taken until it is gone. */
  const isDone = useRef(false)

  const hasNewText = cleanTaskText(content) !== cleanTaskText(saved)
  const problem = validateTaskText(content)
  // Without a word on a long text that was already there: it is never cut, and the
  // task can still go to a class.
  const isTooLong = hasNewText && problem === "textTooLong"
  const hasEvent = event !== undefined
  // A task that never had a text can still be attached.
  const isComplete = isEdit
    ? edited !== undefined &&
      (!problem || !hasNewText) &&
      (hasNewText || hasEvent)
    : !problem && hasEvent
  // The text alone is not saved without a word: the student picks again.
  const ready = isComplete && !isGone

  const write = async (): Promise<boolean> => {
    const target = event && toTaskTarget(event, zone)
    if (!edited) return target !== undefined && addTask(target, content)
    const undo = await changeTask(edited.uuid, {
      content: hasNewText ? content : undefined,
      target,
    })
    if (undo && event !== undefined)
      announceAttachedTask({ uuid: edited.uuid, undo })
    return undo !== undefined
  }

  const close = () => {
    if (isDone.current) return
    isDone.current = true
    router.back()
  }

  const save = async () => {
    if (!ready || savingRef.current || isDone.current) return
    const ok = await whileSaving(savingRef, setSaving, write)
    if (!ok) {
      haptics.error()
      return
    }
    haptics.success()
    AccessibilityInfo.announceForAccessibility(
      t(isEdit ? "tasksHub.edit.success" : "tasksHub.quickAdd.success"),
    )
    close()
  }

  const days = groupPickerDays(pickerEvents, now, zone, locale)
  const dayTitle = (day: PickerDay) =>
    day.label.kind === "date"
      ? day.label.text
      : t(`tasksHub.countdown.${day.label.kind}`)

  return (
    <>
      <Stack.Screen
        options={{
          title: t(isEdit ? "tasksHub.edit.title" : "tasksHub.quickAdd.title"),
        }}
      />
      <SheetHeader
        testID="task-add"
        cancel={{
          label: t("tasksHub.quickAdd.cancel"),
          onPress: close,
          disabled: saving,
        }}
        save={{
          label: t(isEdit ? "tasksHub.edit.save" : "tasksHub.quickAdd.save"),
          onPress: () => void save(),
          disabled: !ready || saving,
        }}
        loading={saving}
        dismissDisabled={hasNewText || saving}
      />
      <RootPage
        scrollsUnderHeader
        surface="grouped"
        lane="readable"
        testID="task-add-layout-owner"
      >
        {({ laneStyle }) => (
          // One virtualized list for the whole sheet — the task field heads
          // it, then a section per day — so a month of classes stays cheap.
          // The keyboard-aware scroller keeps the field above the keyboard
          // and lets a tap on a class land while the keyboard is open.
          <SectionList<CalendarEvent, PickerDay>
            testID="task-add-scroll-owner"
            renderScrollComponent={renderKeyboardAwareScroll}
            {...headerScrollProps(true)}
            sections={days}
            // An id from outside can be any text. The prefix keeps it apart from
            // "header" and "footer", which the list uses for itself.
            keyExtractor={({ identity }) => `class:${eventKey(identity)}`}
            extraData={{ event, saving }}
            stickySectionHeadersEnabled={false}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode={
              Platform.OS === "ios" ? "interactive" : "on-drag"
            }
            contentContainerStyle={[laneStyle, styles.content]}
            ListHeaderComponent={
              <>
                {failure ? (
                  <ErrorNotice
                    testID="task-add-error"
                    message={t(failure)}
                    compact
                    style={styles.notice}
                  />
                ) : null}
                <ListSection testID="task-add-content-section">
                  <ListCell testID="task-add-content-cell">
                    <TextField
                      testID="task-add-content-input"
                      variant="grouped"
                      label=""
                      accessibilityLabel={t("tasksHub.quickAdd.content")}
                      placeholder={t("tasksHub.quickAdd.placeholder")}
                      value={content}
                      onChangeText={setDraft}
                      error={
                        isTooLong
                          ? t("tasksHub.quickAdd.tooLong", {
                              limit: ACCOUNT_LIMITS.texts.task.text,
                            })
                          : undefined
                      }
                      autoCapitalize="sentences"
                      // To attach a task, the classes come first: no keyboard over them.
                      autoFocus={!isEdit}
                      returnKeyType="done"
                      submitBehavior="blurAndSubmit"
                      onSubmitEditing={() => void save()}
                      disabled={saving}
                    />
                  </ListCell>
                </ListSection>
                {days.length > 0 ? (
                  <ListSectionHeader
                    title={t(
                      isEdit
                        ? "tasksHub.withoutClass.attach"
                        : "tasksHub.quickAdd.picker.title",
                    )}
                    detail={t("tasksHub.quickAdd.picker.footer")}
                    testID="task-add-picker"
                  />
                ) : null}
              </>
            }
            ListEmptyComponent={
              <StatusView
                kind="empty"
                presentation="section"
                symbol={{ ios: "calendar", android: "event" }}
                title={t("tasksHub.quickAdd.picker.empty.title")}
                caption={t("tasksHub.quickAdd.picker.empty.caption")}
                testID="task-add-picker-empty"
              />
            }
            renderSectionHeader={({ section }) => (
              <View style={styles.dayGap}>
                <ListSectionHeader
                  title={dayTitle(section)}
                  testID={`task-add-day-${section.key}`}
                />
              </View>
            )}
            renderItem={({ item, index, section }) => {
              const when = eventWhen(item, now, locale, zone, uses24HourClock)
              return (
                <ListRow
                  testID={`task-add-event-${eventKey(item.identity)}`}
                  position={listRowPosition(index, section.data.length)}
                  label={displayEventTitle(
                    item.title,
                    t("calendar.event.noTitle"),
                  )}
                  // The day is the section header; the row adds time and room.
                  subtitle={joinParts([
                    when.time ?? t("calendar.allDay"),
                    item.location,
                  ])}
                  leading={{
                    element: <ColorDot color={item.color} size="large" />,
                    width: ColorDotSize.large,
                  }}
                  selected={item === event}
                  hint={t("tasksHub.quickAdd.picker.hint")}
                  disabled={saving}
                  onPress={() => {
                    haptics.selection()
                    pick(item)
                  }}
                />
              )
            }}
          />
        )}
      </RootPage>
    </>
  )
}

// A module function (stable identity) so the list never remounts its scroller.
function renderKeyboardAwareScroll(props: ScrollViewProps) {
  return <KeyboardAwareScrollView {...props} bottomOffset={Spacing.four} />
}

const styles = StyleSheet.create({
  content: { paddingTop: Spacing.four, paddingBottom: Spacing.five },
  notice: { marginBottom: Spacing.three },
  dayGap: { paddingTop: Spacing.four },
})
