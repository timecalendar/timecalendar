import { Stack } from "expo-router"
import { useState } from "react"
import { useTranslation } from "react-i18next"
import { Linking, Platform } from "react-native"

import {
  DateTimePicker,
  NativeList,
  NativeListRadioDialog,
  NativeListRow,
  NativeListSection,
  NativeListSwitchRow,
  NativeListTimeRow,
} from "@/components/chrome"
import { haptics } from "@/design"
import { resolveLocale } from "@/features/calendar/data"
import {
  CLASS_REMINDER_LEAD_MINUTES,
  type ClassReminderLeadMinutes,
  type ClassReminderPrefs,
  type ClassReminderToggle,
  formatReminderDuration,
  updateClassReminderPrefs,
  useClassReminderPrefs,
} from "@/features/class-reminders/data"
import {
  promptNotificationPermission,
  useNotificationPermissionStatus,
} from "@/features/notifications/data"
import { useColorScheme } from "@/hooks/use-color-scheme"
import { useUses24HourClock } from "@/hooks/use-uses-24-hour-clock"

import { briefingTimeAsDate, formatBriefingTime } from "./format"

function toggle(key: ClassReminderToggle) {
  return (value: boolean): void => {
    haptics.selection()
    const change: Partial<ClassReminderPrefs> = {}
    change[key] = value
    updateClassReminderPrefs(change)
  }
}

function setBriefingTime(date: Date): void {
  updateClassReminderPrefs({
    eveningBriefingHour: date.getHours(),
    eveningBriefingMinute: date.getMinutes(),
  })
}

// The offline class-reminder settings (reached from Notifications). Three
// grouped sections — the master switch, the smart triggers, the evening
// briefing — with the trigger and briefing sections collapsed while the master
// switch is off (their values are kept), mirroring the notification settings.
export function ClassRemindersScreen() {
  const { t } = useTranslation()
  const prefs = useClassReminderPrefs()
  const permission = useNotificationPermissionStatus()
  const [leadOpen, setLeadOpen] = useState(false)
  const [timeOpen, setTimeOpen] = useState(false)

  // Turning reminders on is the one moment the OS is asked, when it still can.
  const setEnabled = (enabled: boolean) => {
    haptics.selection()
    updateClassReminderPrefs({ enabled })
    if (enabled && permission === "not_determined") {
      void promptNotificationPermission().catch(() => {})
    }
  }

  return (
    <>
      <Stack.Screen options={{ title: t("classReminders.title") }} />
      <NativeList>
        <NativeListSection
          footer={t("classReminders.master.footer")}
          testID="class-reminders-master-section"
        >
          <NativeListSwitchRow
            label={t("classReminders.master.label")}
            value={prefs.enabled}
            testID="class-reminders-master-row"
            switchTestID="class-reminders-master-switch"
            onValueChange={setEnabled}
          />
        </NativeListSection>
        {prefs.enabled && permission === "denied" ? (
          <NativeListSection
            footer={t("classReminders.permission.denied")}
            testID="class-reminders-permission-denied"
          >
            <NativeListRow
              kind="action"
              label={t("classReminders.permission.openSettings")}
              testID="class-reminders-open-settings"
              onPress={() => void Linking.openSettings().catch(() => {})}
            />
          </NativeListSection>
        ) : null}
        {prefs.enabled ? (
          <TriggersSection prefs={prefs} onOpenLead={() => setLeadOpen(true)} />
        ) : null}
        {prefs.enabled ? (
          <BriefingSection prefs={prefs} onOpenTime={() => setTimeOpen(true)} />
        ) : null}
      </NativeList>

      <LeadDialog
        visible={leadOpen}
        prefs={prefs}
        onClose={() => setLeadOpen(false)}
      />
      {timeOpen && Platform.OS === "android" ? (
        <BriefingTimeDialog prefs={prefs} onClose={() => setTimeOpen(false)} />
      ) : null}
    </>
  )
}

function useLeadLabel() {
  const { t } = useTranslation()
  return (minutes: number) =>
    t("classReminders.lead.value", {
      duration: formatReminderDuration(minutes, t),
    })
}

function TriggersSection({
  prefs,
  onOpenLead,
}: {
  prefs: ClassReminderPrefs
  onOpenLead: () => void
}) {
  const { t } = useTranslation()
  const leadLabel = useLeadLabel()
  return (
    <NativeListSection
      title={t("classReminders.section.triggers")}
      footer={t("classReminders.triggers.footer")}
      testID="class-reminders-triggers-section"
    >
      <NativeListSwitchRow
        label={t("classReminders.firstClass.label")}
        value={prefs.firstClassEnabled}
        testID="class-reminders-first-class-row"
        switchTestID="class-reminders-first-class-switch"
        onValueChange={toggle("firstClassEnabled")}
      />
      {prefs.firstClassEnabled ? (
        <NativeListRow
          kind={Platform.OS === "ios" ? "navigation" : "action"}
          label={t("classReminders.lead.label")}
          value={leadLabel(prefs.firstClassLeadMinutes)}
          testID="class-reminders-lead-row"
          href="/class-reminder-lead"
          onPress={onOpenLead}
        />
      ) : null}
      <NativeListSwitchRow
        label={t("classReminders.postGap.label")}
        value={prefs.postGapEnabled}
        testID="class-reminders-post-gap-row"
        switchTestID="class-reminders-post-gap-switch"
        onValueChange={toggle("postGapEnabled")}
      />
      <NativeListSwitchRow
        label={t("classReminders.examsChecklists.label")}
        value={prefs.examsAndChecklistsEnabled}
        testID="class-reminders-exams-row"
        switchTestID="class-reminders-exams-switch"
        onValueChange={toggle("examsAndChecklistsEnabled")}
      />
      <NativeListSwitchRow
        label={t("classReminders.everyClass.label")}
        value={prefs.everyClassEnabled}
        testID="class-reminders-every-class-row"
        switchTestID="class-reminders-every-class-switch"
        onValueChange={toggle("everyClassEnabled")}
      />
    </NativeListSection>
  )
}

function BriefingSection({
  prefs,
  onOpenTime,
}: {
  prefs: ClassReminderPrefs
  onOpenTime: () => void
}) {
  const { t, i18n } = useTranslation()
  const uses24HourClock = useUses24HourClock()
  return (
    <NativeListSection
      title={t("classReminders.section.briefing")}
      footer={t("classReminders.footer.skipped")}
      testID="class-reminders-briefing-section"
    >
      <NativeListSwitchRow
        label={t("classReminders.briefing.label")}
        value={prefs.eveningBriefingEnabled}
        testID="class-reminders-briefing-row"
        switchTestID="class-reminders-briefing-switch"
        onValueChange={toggle("eveningBriefingEnabled")}
      />
      {prefs.eveningBriefingEnabled ? (
        <NativeListTimeRow
          label={t("classReminders.briefing.time")}
          value={briefingTimeAsDate(
            prefs.eveningBriefingHour,
            prefs.eveningBriefingMinute,
          )}
          displayValue={formatBriefingTime(
            prefs.eveningBriefingHour,
            prefs.eveningBriefingMinute,
            resolveLocale(i18n.language),
            uses24HourClock,
          )}
          testID="class-reminders-briefing-time-row"
          onChange={setBriefingTime}
          onAndroidPress={onOpenTime}
        />
      ) : null}
      {prefs.eveningBriefingEnabled ? (
        <NativeListSwitchRow
          label={t("classReminders.briefing.silent")}
          value={prefs.silentWhenNoClasses}
          testID="class-reminders-silent-row"
          switchTestID="class-reminders-silent-switch"
          onValueChange={toggle("silentWhenNoClasses")}
        />
      ) : null}
    </NativeListSection>
  )
}

// Android picks the lead time in an M3 radio dialog (iOS pushes
// /class-reminder-lead instead; the dialog renders nothing there).
function LeadDialog({
  visible,
  prefs,
  onClose,
}: {
  visible: boolean
  prefs: ClassReminderPrefs
  onClose: () => void
}) {
  const { t } = useTranslation()
  const leadLabel = useLeadLabel()
  const choose = (minutes: ClassReminderLeadMinutes) => {
    if (minutes !== prefs.firstClassLeadMinutes) haptics.selection()
    updateClassReminderPrefs({ firstClassLeadMinutes: minutes })
    onClose()
  }
  return (
    <NativeListRadioDialog
      visible={visible}
      title={t("classReminders.lead.title")}
      cancelLabel={t("classReminders.action.cancel")}
      value={String(prefs.firstClassLeadMinutes)}
      options={CLASS_REMINDER_LEAD_MINUTES.map((minutes) => ({
        value: String(minutes),
        label: leadLabel(minutes),
      }))}
      testID="class-reminders-lead-dialog"
      onDismiss={onClose}
      onSelect={(value) => choose(Number(value) as ClassReminderLeadMinutes)}
    />
  )
}

// The Android M3 time dialog for the briefing time (iOS edits inline).
function BriefingTimeDialog({
  prefs,
  onClose,
}: {
  prefs: ClassReminderPrefs
  onClose: () => void
}) {
  const uses24HourClock = useUses24HourClock()
  const themeVariant = useColorScheme() === "dark" ? "dark" : "light"
  return (
    <DateTimePicker
      mode="time"
      presentation="dialog"
      themeVariant={themeVariant}
      value={briefingTimeAsDate(
        prefs.eveningBriefingHour,
        prefs.eveningBriefingMinute,
      )}
      {...(uses24HourClock !== null ? { is24Hour: uses24HourClock } : {})}
      onValueChange={(_event, date) => {
        onClose()
        // The Compose dialog can confirm with no selection (an invalid or
        // epoch Date): that is a cancel.
        if (Number.isFinite(date.getTime()) && date.getTime() !== 0) {
          haptics.selection()
          setBriefingTime(date)
        }
      }}
      onDismiss={onClose}
    />
  )
}
