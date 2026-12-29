import { router } from "expo-router"
import { useTranslation } from "react-i18next"
import { StyleSheet, View } from "react-native"

import { Suggestion } from "@/design"
import { useClassReminderPrefs } from "@/features/class-reminders/data"
import {
  dismissNotificationInvitation,
  useNotificationInvitation,
} from "@/features/notifications/data"
import { Spacing } from "@/theme"

import type { HomeScreenController } from "./use-home-screen-controller"

function hasReadyTimetable(home: HomeScreenController) {
  return (
    !home.calendarsFailed &&
    home.calendars.some(
      (calendar) =>
        calendar.visible &&
        !calendar.awaitingClasses &&
        !calendar.unavailableSince,
    )
  )
}

export function HomeNotificationInvitation({
  home,
}: {
  home: HomeScreenController
}) {
  const { t } = useTranslation()
  const offer = useNotificationInvitation()
  const reminders = useClassReminderPrefs()
  if (!hasReadyTimetable(home)) return null
  // An old automatic registration is being retired. The reminder card
  // never asked about those alerts, so its answer must not hide this offer.
  if (
    offer !== "previouslyRegistered" &&
    (offer !== "offer" ||
      reminders.enabled ||
      reminders.onboardingPromptDismissed)
  )
    return null
  return (
    <View style={styles.container}>
      <Suggestion
        icon={{ ios: "bell", android: "notifications" }}
        title={
          offer === "previouslyRegistered"
            ? t("notifications.invitation.previouslyRegistered")
            : t("notifications.invitation.title")
        }
        action={t("notifications.invitation.action")}
        dismissLabel={t("notifications.invitation.dismiss")}
        onDismiss={dismissNotificationInvitation}
        onPress={() => {
          dismissNotificationInvitation()
          router.push("/notification-settings")
        }}
        testID="home-notifications"
      />
    </View>
  )
}

const styles = StyleSheet.create({ container: { marginTop: Spacing.four } })
