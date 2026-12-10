import { router, Stack } from "expo-router"
import { useState } from "react"
import { useTranslation } from "react-i18next"

import { NativeListNumericEditor } from "@/components/chrome"
import { haptics } from "@/design"
import { useNotificationPreferences } from "@/features/notifications/data"

import {
  type CustomDaysValidationError,
  validateCustomDays,
} from "./notification-choices"

const IDS = {
  container: "notifications-custom-sheet",
  field: "notifications-custom-field",
  cancel: "notifications-custom-cancel",
  submit: "notifications-custom-done",
  message: "notifications-custom-validation",
} as const

// A saved custom value closes the sheet AND the Days Ahead list beneath it:
// the choice is made, so the user lands back on Notification Settings, the
// way a picker commits. Without that route beneath (a deep link), it pops.
function returnToSettings() {
  if (router.canDismiss()) router.dismissTo("/notification-settings")
  else router.back()
}

export function NotificationDaysCustomScreen() {
  const { t } = useTranslation()
  const preferences = useNotificationPreferences()
  const [validation, setValidation] =
    useState<CustomDaysValidationError | null>(null)
  return (
    <>
      <Stack.Screen options={{ title: t("notifications.custom.title") }} />
      <NativeListNumericEditor
        title={t("notifications.custom.title")}
        label={t("notifications.custom.label")}
        initialValue={String(preferences.nbDaysAhead)}
        cancelLabel={t("notifications.action.cancel")}
        submitLabel={t("notifications.action.done")}
        validationMessage={
          validation
            ? t(`notifications.custom.validation.${validation}`)
            : undefined
        }
        ids={IDS}
        range={{
          min: 1,
          max: 30,
          format: (count) => t("notifications.days.value", { count }),
        }}
        onCancel={() => router.back()}
        onSubmit={(draft) => {
          const result = validateCustomDays(draft)
          if (result.state !== "valid") {
            haptics.error()
            setValidation(result.state)
            return
          }
          haptics.success()
          preferences.setNbDaysAhead(result.value)
          returnToSettings()
        }}
      />
    </>
  )
}
