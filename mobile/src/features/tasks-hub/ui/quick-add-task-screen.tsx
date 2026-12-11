import { router, Stack, useLocalSearchParams } from "expo-router"
import { useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { AccessibilityInfo, StyleSheet } from "react-native"

import { SheetHeader } from "@/components/chrome"
import {
  ColorDot,
  ErrorNotice,
  haptics,
  KeyboardSafeActionLayout,
  ListCell,
  ListRow,
  ListSection,
  RootPage,
  StatusView,
  TextField,
} from "@/design"
import {
  displayEventTitle,
  eventUidFromParam,
  resolveLocale,
} from "@/features/calendar/data"
import {
  eventWhen,
  joinDot,
  useTaskActions,
  useTasksHub,
} from "@/features/tasks-hub/data"
import { useUses24HourClock } from "@/hooks/use-uses-24-hour-clock"
import { ColorDotSize, Spacing } from "@/theme"

// The quick-add sheet (a compose sheet, like Feedback): Cancel / title / Add in
// the native header, the task text in a grouped field, then the upcoming
// classes as a single-choice list. Adding appends the task to the chosen
// event's checklist through the event-checklists repository.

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

export function QuickAddTaskScreen() {
  const { t, i18n } = useTranslation()
  const locale = resolveLocale(i18n.language)
  const uses24HourClock = useUses24HourClock()
  const params = useLocalSearchParams<{ eventUid?: string | string[] }>()
  const [selected, setSelected] = useState<string | undefined>(() =>
    eventUidFromParam(params.eventUid),
  )
  // The preselected event stays pickable even past the picker's cap.
  const { pickerEvents, now, zone } = useTasksHub({
    pinnedEventUid: eventUidFromParam(params.eventUid),
  })
  const { addTask, failed } = useTaskActions()
  const [content, setContent] = useState("")
  const [saving, setSaving] = useState(false)
  const savingRef = useRef(false)

  const ready =
    content.trim().length > 0 &&
    selected !== undefined &&
    pickerEvents.some((event) => event.id === selected)

  const save = async () => {
    if (!ready || selected === undefined || savingRef.current) return
    const ok = await whileSaving(savingRef, setSaving, () =>
      addTask(selected, content),
    )
    if (!ok) {
      haptics.error()
      return
    }
    haptics.success()
    AccessibilityInfo.announceForAccessibility(t("tasksHub.quickAdd.success"))
    router.back()
  }

  return (
    <>
      <Stack.Screen options={{ title: t("tasksHub.quickAdd.title") }} />
      <SheetHeader
        testID="task-add"
        cancel={{
          label: t("tasksHub.quickAdd.cancel"),
          onPress: () => router.back(),
          disabled: saving,
        }}
        save={{
          label: t("tasksHub.quickAdd.save"),
          onPress: () => void save(),
          disabled: !ready || saving,
        }}
        loading={saving}
        dismissDisabled={content.trim().length > 0 || saving}
      />
      <RootPage
        scrollsUnderHeader
        surface="grouped"
        lane="readable"
        testID="task-add-layout-owner"
      >
        {() => (
          <KeyboardSafeActionLayout
            testID="task-add-keyboard-layout"
            contentTestID="task-add-scroll-owner"
            contentContainerStyle={styles.form}
          >
            {failed ? (
              <ErrorNotice
                testID="task-add-error"
                message={t("tasksHub.quickAdd.failure")}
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
                  onChangeText={setContent}
                  autoCapitalize="sentences"
                  autoFocus
                  returnKeyType="done"
                  submitBehavior="blurAndSubmit"
                  onSubmitEditing={() => void save()}
                  disabled={saving}
                />
              </ListCell>
            </ListSection>

            {pickerEvents.length === 0 ? (
              <StatusView
                kind="empty"
                presentation="section"
                symbol={{ ios: "calendar", android: "event" }}
                title={t("tasksHub.quickAdd.picker.empty.title")}
                caption={t("tasksHub.quickAdd.picker.empty.caption")}
                testID="task-add-picker-empty"
              />
            ) : (
              <ListSection
                title={t("tasksHub.quickAdd.picker.title")}
                footer={t("tasksHub.quickAdd.picker.footer")}
                testID="task-add-picker"
              >
                {pickerEvents.map((event) => {
                  const when = eventWhen(
                    event,
                    now,
                    locale,
                    zone,
                    uses24HourClock,
                  )
                  return (
                    <ListRow
                      key={event.id}
                      testID={`task-add-event-${event.id}`}
                      label={displayEventTitle(
                        event.title,
                        t("calendar.event.noTitle"),
                      )}
                      subtitle={joinDot([
                        when.day ?? t("tasksHub.countdown.today"),
                        when.time ?? t("calendar.allDay"),
                        event.location,
                      ])}
                      leading={{
                        element: <ColorDot color={event.color} size="large" />,
                        width: ColorDotSize.large,
                      }}
                      selected={event.id === selected}
                      hint={t("tasksHub.quickAdd.picker.hint")}
                      disabled={saving}
                      onPress={() => {
                        haptics.selection()
                        setSelected(event.id)
                      }}
                    />
                  )
                })}
              </ListSection>
            )}
          </KeyboardSafeActionLayout>
        )}
      </RootPage>
    </>
  )
}

const styles = StyleSheet.create({
  form: { gap: 0 },
  notice: { marginBottom: Spacing.three },
})
