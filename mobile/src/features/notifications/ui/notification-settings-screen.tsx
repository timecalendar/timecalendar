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
import { useClassReminderPrefs } from "@/features/class-reminders/data"
import {
  type NotificationFrequency,
  promptNotificationPermission,
  useNotificationPermissionStatus,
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
  const permission = useNotificationPermissionStatus()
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

  // Turning the subscription on is the explicit moment to ask the OS, when it
  // still can (a refusal is recovered through the settings section instead).
  const setIsActive = (isActive: boolean) => {
    haptics.selection()
    preferences.setIsActive(isActive)
    if (isActive && permission === "not_determined") {
      void promptNotificationPermission().catch(() => {})
    }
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
          isActive={preferences.isActive}
        />
        <NativeListSection
          title={t("notifications.section.subscription")}
          // While a change is on its way to the server the footer says so;
          // the sync error alert above takes over if it fails.
          footer={
            saving
              ? t("notifications.sync.saving")
              : t("notifications.subscription.help")
          }
        >
          <NativeListSwitchRow
            label={t("notifications.subscription.label")}
            value={preferences.isActive}
            testID="notifications-subscription-row"
            switchTestID="notifications-is-active-switch"
            onValueChange={setIsActive}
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
        {/* Device-scheduled, opt-in class reminders: independent of the
            server subscription above, so always reachable. */}
        <NativeListSection
          footer={t("classReminders.entry.footer")}
          testID="notifications-class-reminders-section"
        >
          <NativeListRow
            kind={Platform.OS === "ios" ? "navigation" : "action"}
            label={t("classReminders.entry.label")}
            value={
              classReminders.enabled
                ? t("classReminders.entry.on")
                : t("classReminders.entry.off")
            }
            testID="notifications-class-reminders-row"
            href="/class-reminders"
            onPress={() => router.push("/class-reminders")}
          />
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
