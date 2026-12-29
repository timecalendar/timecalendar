import { router, Stack } from "expo-router"
import { useState } from "react"
import { useTranslation } from "react-i18next"
import { Platform } from "react-native"

import {
  NativeList,
  NativeListNumericEditor,
  NativeListRadioDialog,
  NativeListRow,
  NativeListSection,
  NativeListSwitchRow,
} from "@/components/chrome"
import { haptics } from "@/design"
import {
  updateClassReminderPrefs,
  useClassReminderPrefs,
} from "@/features/class-reminders/data"
import {
  type NotificationFrequency,
  useNotificationPreferences,
} from "@/features/notifications/data"

import {
  type CustomDaysValidationError,
  NOTIFICATION_DAY_CHOICES,
  NOTIFICATION_FREQUENCIES,
  type NotificationDaysChoice,
  selectedDaysChoice,
  validateCustomDays,
} from "./notification-choices"
import { NotificationPermissionSection } from "./notification-permission-section"
import { NotificationSyncStatus } from "./notification-sync-status"
import { useNotificationChoice } from "./use-notification-choice"

const CUSTOM_EDITOR_IDS = {
  container: "notifications-custom-dialog",
  field: "notifications-custom-field",
  cancel: "notifications-custom-cancel",
  submit: "notifications-custom-save",
  message: "notifications-custom-validation",
} as const

export default function NotificationSettingsScreen() {
  const { t } = useTranslation()
  const preferences = useNotificationPreferences()
  const classReminders = useClassReminderPrefs()
  const { permission, choose, revision } = useNotificationChoice()
  const [frequencyOpen, setFrequencyOpen] = useState(false)
  const [daysOpen, setDaysOpen] = useState(false)
  const [customOpen, setCustomOpen] = useState(false)
  const [customValidation, setCustomValidation] =
    useState<CustomDaysValidationError | null>(null)
  const selectedDays = selectedDaysChoice(preferences.nbDaysAhead)
  const dayValue = t("notifications.days.value", {
    count: preferences.nbDaysAhead,
  })
  const frequencyLabel = t(`notifications.frequency.${preferences.frequency}`)
  const saving = preferences.status.state === "pending"
  const daysRange = {
    min: 1,
    max: 30,
    format: (count: number) => t("notifications.days.value", { count }),
  }

  const submitCustom = (draft: string) => {
    const result = validateCustomDays(draft)
    if (result.state !== "valid") {
      setCustomValidation(result.state)
      return
    }
    haptics.success()
    preferences.setNbDaysAhead(result.value)
    setCustomValidation(null)
    setCustomOpen(false)
  }

  const chooseDays = (choice: NotificationDaysChoice) => {
    if (choice === "custom") {
      setDaysOpen(false)
      setCustomValidation(null)
      setCustomOpen(true)
      return
    }
    haptics.selection()
    preferences.setNbDaysAhead(Number(choice))
    setDaysOpen(false)
  }

  return (
    <>
      <Stack.Screen options={{ title: t("notifications.title") }} />
      <NativeList>
        <NotificationSyncStatus
          status={preferences.status}
          retry={preferences.retry}
        />
        <NotificationPermissionSection
          permission={permission}
          isActive={preferences.isActive || classReminders.enabled}
        />
        <NativeListSection
          title={t("notifications.section.subscription")}
          footer={[
            t("notifications.subscription.help"),
            saving && t("notifications.sync.saving"),
          ]
            .filter(Boolean)
            .join(" ")}
        >
          <NativeListSwitchRow
            label={t("notifications.subscription.label")}
            value={preferences.isActive}
            testID="notifications-subscription-row"
            switchTestID="notifications-is-active-switch"
            key={revision}
            onValueChange={choose(preferences.setIsActive)}
          />
        </NativeListSection>
        {/* Delivery only matters while subscribed: it collapses when the
            switch is off (the saved values are kept for when it comes back). */}
        {preferences.isActive ? (
          <NativeListSection
            title={t("notifications.section.delivery")}
            footer={`${t("notifications.frequency.help")} ${t("notifications.days.help")}`}
            testID="notifications-delivery-section"
          >
            <NativeListRow
              kind={Platform.OS === "ios" ? "navigation" : "action"}
              label={t("notifications.frequency.label")}
              value={frequencyLabel}
              testID="notifications-frequency-row"
              href="/notification-frequency"
              onPress={() => setFrequencyOpen(true)}
            />
            <NativeListRow
              kind={Platform.OS === "ios" ? "navigation" : "action"}
              label={t("notifications.days.label")}
              value={dayValue}
              testID="notifications-days-row"
              href="/notification-days-ahead"
              onPress={() => setDaysOpen(true)}
            />
          </NativeListSection>
        ) : null}
        <NativeListSection
          title={t("notifications.section.local")}
          footer={t("notifications.local.help")}
          testID="notifications-class-reminders-section"
        >
          <NativeListSwitchRow
            key={revision}
            label={t("classReminders.entry.label")}
            value={classReminders.enabled}
            testID="notifications-reminders-row"
            switchTestID="notifications-reminders-switch"
            onValueChange={choose((enabled) =>
              updateClassReminderPrefs({ enabled }),
            )}
          />
          {classReminders.enabled ? (
            <NativeListRow
              kind={Platform.OS === "ios" ? "navigation" : "action"}
              label={t("notifications.local.edit")}
              testID="notifications-class-reminders-row"
              href="/class-reminders"
              onPress={() => router.push("/class-reminders")}
            />
          ) : null}
        </NativeListSection>
      </NativeList>

      <NativeListRadioDialog
        visible={frequencyOpen}
        title={t("notifications.frequency.title")}
        cancelLabel={t("notifications.action.cancel")}
        value={preferences.frequency}
        options={NOTIFICATION_FREQUENCIES.map(({ value, labelKey }) => ({
          value,
          label: t(labelKey),
        }))}
        testID="notifications-frequency-dialog"
        onDismiss={() => setFrequencyOpen(false)}
        onSelect={(value: NotificationFrequency) => {
          if (value !== preferences.frequency) haptics.selection()
          preferences.setFrequency(value)
          setFrequencyOpen(false)
        }}
      />
      <NativeListRadioDialog
        visible={daysOpen}
        title={t("notifications.days.title")}
        cancelLabel={t("notifications.action.cancel")}
        value={selectedDays}
        options={NOTIFICATION_DAY_CHOICES.map(({ value, days }) => ({
          value,
          label:
            days === null
              ? t("notifications.days.customWithValue", { value: dayValue })
              : t("notifications.days.value", { count: days }),
        }))}
        testID="notifications-days-dialog"
        onDismiss={() => setDaysOpen(false)}
        onSelect={chooseDays}
      />
      {customOpen ? (
        <NativeListNumericEditor
          title={t("notifications.custom.title")}
          label={t("notifications.custom.label")}
          initialValue={String(preferences.nbDaysAhead)}
          cancelLabel={t("notifications.action.cancel")}
          submitLabel={t("notifications.action.save")}
          validationMessage={
            customValidation
              ? t(`notifications.custom.validation.${customValidation}`)
              : undefined
          }
          ids={CUSTOM_EDITOR_IDS}
          range={daysRange}
          onCancel={() => {
            setCustomValidation(null)
            setCustomOpen(false)
          }}
          onSubmit={submitCustom}
        />
      ) : null}
    </>
  )
}
