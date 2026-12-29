import { useTranslation } from "react-i18next"
import { Linking } from "react-native"

import { NativeListRow, NativeListSection } from "@/components/chrome"
import {
  type NotificationPermissionState,
  promptNotificationPermission,
} from "@/features/notifications/data"

// The OS-permission recovery surface. Refused at the system level → only the
// system settings can turn notifications back on, so say so and link there.
// Android can also report a swipe as a block. Link Settings but allow retry.
// Still undecided while the subscription is on → offer the prompt explicitly
// (permissions are only ever requested on an explicit user action). Authorized
// / unknown → nothing.
export function NotificationPermissionSection({
  permission,
  isActive,
}: {
  permission: NotificationPermissionState
  isActive: boolean
}) {
  const { t } = useTranslation()
  if (permission === "denied" || permission === "blocked_or_dismissed") {
    return (
      <NativeListSection
        title={t("notifications.section.permission")}
        footer={
          permission === "denied"
            ? t("notifications.permission.denied")
            : t("notifications.permission.inactive")
        }
        testID="notifications-permission-denied"
      >
        <NativeListRow
          kind="action"
          label={t("notifications.permission.openSettings")}
          hint={t("notifications.permission.openSettingsHint")}
          testID="notifications-open-settings"
          onPress={() => void Linking.openSettings().catch(() => {})}
        />
      </NativeListSection>
    )
  }
  if (permission === "not_determined" && isActive) {
    return (
      <NativeListSection
        title={t("notifications.section.permission")}
        footer={t("notifications.permission.requestHelp")}
        testID="notifications-permission-request"
      >
        <NativeListRow
          kind="action"
          label={t("notifications.permission.request")}
          testID="notifications-request-permission"
          onPress={() => void promptNotificationPermission().catch(() => {})}
        />
      </NativeListSection>
    )
  }
  return null
}
