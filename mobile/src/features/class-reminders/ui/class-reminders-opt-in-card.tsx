import { useState } from "react"
import { useTranslation } from "react-i18next"
import { StyleSheet, View } from "react-native"

import { Button, ButtonRow, haptics, ListRow, ListSection } from "@/design"
import {
  updateClassReminderPrefs,
  useClassReminderPrefs,
} from "@/features/class-reminders/data"
import {
  type NotificationPermissionState,
  promptNotificationPermission,
  useNotificationPermissionStatus,
} from "@/features/notifications/data"
import { Spacing } from "@/theme"

// The light opt-in offered once, right after the first calendar import: two
// pre-selected rows (the first class 30 min before, the 20:30 evening briefing)
// on the shared grouped list surface, and "Turn on" / "Not now". Nothing is on
// until the student taps "Turn on" AND the OS grants notifications; either
// answer retires the card for good (onboardingPromptDismissed). Hidden once
// reminders are on or the card was answered.
// Asks the OS only when it still can; a failed prompt counts as a refusal.
async function notificationsGranted(
  permission: NotificationPermissionState,
): Promise<boolean> {
  if (permission === "authorized") return true
  const status = await promptNotificationPermission().catch(() => "denied")
  return status === "authorized"
}

export function ClassRemindersOptInCard() {
  const { t } = useTranslation()
  const prefs = useClassReminderPrefs()
  const permission = useNotificationPermissionStatus()
  const [firstClass, setFirstClass] = useState(true)
  const [briefing, setBriefing] = useState(true)
  const [busy, setBusy] = useState(false)
  const [denied, setDenied] = useState(false)

  if (prefs.enabled || prefs.onboardingPromptDismissed) return null

  const enable = () => {
    setBusy(true)
    void notificationsGranted(permission)
      .then((granted) => {
        if (!granted) {
          haptics.warning()
          setDenied(true)
          return
        }
        haptics.success()
        updateClassReminderPrefs({
          enabled: true,
          firstClassEnabled: firstClass,
          firstClassLeadMinutes: 30,
          eveningBriefingEnabled: briefing,
          eveningBriefingHour: 20,
          eveningBriefingMinute: 30,
          onboardingPromptDismissed: true,
        })
      })
      .finally(() => setBusy(false))
  }

  const later = () => {
    haptics.selection()
    updateClassReminderPrefs({ onboardingPromptDismissed: true })
  }

  return (
    <View testID="class-reminders-opt-in" style={styles.card}>
      <ListSection
        title={t("classReminders.optIn.title")}
        footer={
          denied
            ? t("classReminders.optIn.denied")
            : t("classReminders.optIn.footer")
        }
        testID="class-reminders-opt-in-section"
      >
        <ListRow
          label={t("classReminders.optIn.firstClass")}
          selected={firstClass}
          testID="class-reminders-opt-in-first-class"
          onPress={() => {
            haptics.selection()
            setFirstClass((value) => !value)
          }}
        />
        <ListRow
          label={t("classReminders.optIn.briefing")}
          selected={briefing}
          testID="class-reminders-opt-in-briefing"
          onPress={() => {
            haptics.selection()
            setBriefing((value) => !value)
          }}
        />
      </ListSection>
      <ButtonRow
        primary={
          <Button
            variant="tonal"
            label={t("classReminders.optIn.enable")}
            testID="class-reminders-opt-in-enable"
            disabled={!firstClass && !briefing}
            busy={busy}
            onPress={enable}
          />
        }
        secondary={
          <Button
            variant="text"
            label={t("classReminders.optIn.later")}
            testID="class-reminders-opt-in-later"
            onPress={later}
          />
        }
      />
    </View>
  )
}

const styles = StyleSheet.create({
  card: { alignSelf: "stretch", gap: Spacing.two },
})
