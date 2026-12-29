import { useState } from "react"
import { useTranslation } from "react-i18next"
import { Linking, StyleSheet, View } from "react-native"

import {
  Button,
  ButtonRow,
  haptics,
  Icon,
  ListRow,
  ListSection,
  ThemedText,
} from "@/design"
import { resolveLocale } from "@/features/calendar/data"
import {
  formatReminderDuration,
  updateClassReminderPrefs,
  useClassReminderPrefs,
} from "@/features/class-reminders/data"
import {
  promptNotificationPermission,
  useNotificationPermissionStatus,
} from "@/features/notifications/data"
import { useUses24HourClock } from "@/hooks/use-uses-24-hour-clock"
import { IconSize, ListGeometry, Spacing, useTheme } from "@/theme"

import { formatBriefingTime } from "./format"

// The card's two choices, fixed: the first class 30 min before, the evening
// briefing at 20:30.
const OPT_IN_LEAD_MINUTES = 30
const OPT_IN_BRIEFING = { hour: 20, minute: 30 } as const

// Names the card for what it is at first glance: a bell and "Notifications",
// one header element for VoiceOver / TalkBack.
function OptInHeader() {
  const { t } = useTranslation()
  const theme = useTheme()
  const title = t("classReminders.optIn.title")
  const subtitle = t("classReminders.optIn.subtitle")
  return (
    <View
      accessible
      accessibilityRole="header"
      accessibilityLabel={`${title}. ${subtitle}`}
      testID="class-reminders-opt-in-header"
      style={styles.header}
    >
      <Icon
        ios="bell.badge"
        android="notifications"
        size={IconSize.large}
        color={theme.primary}
        scaling="fixed"
        testID="class-reminders-opt-in-bell"
      />
      <View style={styles.headerText}>
        <ThemedText type="headline" numberOfLines={4}>
          {title}
        </ThemedText>
        <ThemedText type="footnote" tone="secondary" numberOfLines={4}>
          {subtitle}
        </ThemedText>
      </View>
    </View>
  )
}

// The light opt-in offered once, right after the first calendar import: two
// pre-selected rows (the first class 30 min before, the 20:30 evening briefing)
// on the shared grouped list surface under a bell "Notifications" header, and
// "Enable notifications" / "Not now". Nothing is on until the student taps
// "Enable notifications" AND the OS grants notifications, and then
// ONLY what the card showed is on: the other triggers are written off (they
// stay one switch away in Settings). Either answer retires the card for good
// (onboardingPromptDismissed). When the OS refuses for good, the primary action
// becomes "Open settings".
export function ClassRemindersOptInCard() {
  const { t, i18n } = useTranslation()
  const prefs = useClassReminderPrefs()
  const permission = useNotificationPermissionStatus()
  const uses24HourClock = useUses24HourClock()
  const [firstClass, setFirstClass] = useState(true)
  const [briefing, setBriefing] = useState(true)
  const [busy, setBusy] = useState(false)
  const [refused, setRefused] = useState(false)

  if (prefs.enabled || prefs.onboardingPromptDismissed) return null
  const blocked =
    permission === "denied" || (refused && permission !== "authorized")

  const enable = () => {
    setBusy(true)
    const request =
      permission === "authorized"
        ? Promise.resolve(permission)
        : promptNotificationPermission()
    void request
      .catch(() => "unknown")
      .then((status) => {
        if (status !== "authorized") {
          haptics.warning()
          setRefused(status === "denied")
          return
        }
        haptics.success()
        updateClassReminderPrefs({
          enabled: true,
          firstClassEnabled: firstClass,
          firstClassLeadMinutes: OPT_IN_LEAD_MINUTES,
          eveningBriefingEnabled: briefing,
          eveningBriefingHour: OPT_IN_BRIEFING.hour,
          eveningBriefingMinute: OPT_IN_BRIEFING.minute,
          postGapEnabled: false,
          examsAndChecklistsEnabled: false,
          everyClassEnabled: false,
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
      <OptInHeader />
      <ListSection
        footer={
          blocked
            ? t("classReminders.optIn.denied")
            : t("classReminders.optIn.footer")
        }
        testID="class-reminders-opt-in-section"
      >
        <ListRow
          label={t("classReminders.optIn.firstClass", {
            duration: formatReminderDuration(OPT_IN_LEAD_MINUTES, t),
          })}
          leading={{ icon: { ios: "alarm", android: "alarm" } }}
          selected={firstClass}
          testID="class-reminders-opt-in-first-class"
          onPress={() => {
            haptics.selection()
            setFirstClass((value) => !value)
          }}
        />
        <ListRow
          label={t("classReminders.optIn.briefing", {
            time: formatBriefingTime(
              OPT_IN_BRIEFING.hour,
              OPT_IN_BRIEFING.minute,
              resolveLocale(i18n.language),
              uses24HourClock,
            ),
          })}
          leading={{ icon: { ios: "moon", android: "bedtime" } }}
          selected={briefing}
          testID="class-reminders-opt-in-briefing"
          onPress={() => {
            haptics.selection()
            setBriefing((value) => !value)
          }}
        />
      </ListSection>
      {permission === "blocked_or_dismissed" ? (
        <Button
          variant="text"
          label={t("classReminders.permission.openSettings")}
          testID="class-reminders-opt-in-open-settings"
          onPress={() => void Linking.openSettings().catch(() => {})}
        />
      ) : null}
      <ButtonRow
        primary={
          blocked ? (
            <Button
              variant="tonal"
              label={t("classReminders.permission.openSettings")}
              testID="class-reminders-opt-in-open-settings"
              onPress={() => void Linking.openSettings().catch(() => {})}
            />
          ) : (
            <Button
              variant="tonal"
              label={t("classReminders.optIn.enable")}
              testID="class-reminders-opt-in-enable"
              disabled={!firstClass && !briefing}
              busy={busy}
              onPress={enable}
            />
          )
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
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.three,
    paddingHorizontal: ListGeometry.rowPaddingHorizontal,
  },
  headerText: { flex: 1, gap: Spacing.half },
})
