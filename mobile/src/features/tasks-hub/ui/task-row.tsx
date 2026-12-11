import { router } from "expo-router"
import { useTranslation } from "react-i18next"
import { Platform, Pressable, StyleSheet, View } from "react-native"

import { ColorDot, Icon, ListCell, ThemedText } from "@/design"
import {
  type AppLocale,
  displayEventTitle,
  eventRoute,
} from "@/features/calendar/data"
import { eventWhen, type HubTask, joinDot } from "@/features/tasks-hub/data"
import {
  ChevronMaxFontScale,
  IconSize,
  ListGeometry,
  Spacing,
  StateOpacity,
  useTheme,
} from "@/theme"

// One task as a Reminders-style row: a circular check and the task text form a
// single checkbox target, and below it a quiet pill names the class that owns
// the task ("● TD Bases de données · 13:30 · Salle 204") and opens its details.

const CHECK_SIZE = IconSize.xlarge - Spacing.one

export interface TaskRowProps {
  task: HubTask
  now: Date
  locale: AppLocale
  zone: string
  uses24HourClock: boolean | null
  onToggle: () => void
}

export function TaskRow({
  task,
  now,
  locale,
  zone,
  uses24HourClock,
  onToggle,
}: TaskRowProps) {
  const { t } = useTranslation()
  const theme = useTheme()
  const { item, owner } = task
  const when = eventWhen(owner, now, locale, zone, uses24HourClock)
  // Android presses ripple (M3 state layer); iOS dims the pressed content.
  const android = Platform.OS === "android"
  const ripple = android ? { color: theme.ripple, foreground: true } : undefined
  const ownerText = joinDot([
    displayEventTitle(owner.title, t("calendar.event.noTitle")),
    when.day,
    when.time ?? t("calendar.allDay"),
    owner.location,
  ])

  return (
    <ListCell testID={`tasks-hub-task-${item.uuid}`} leadingWidth={CHECK_SIZE}>
      <Pressable
        accessibilityRole="checkbox"
        accessibilityState={{ checked: item.isChecked }}
        accessibilityLabel={item.content}
        accessibilityHint={t("tasksHub.task.hint")}
        onPress={onToggle}
        android_ripple={ripple}
        style={({ pressed }) => [
          styles.row,
          pressed && !android && styles.pressed,
        ]}
        testID={`tasks-hub-check-${item.uuid}`}
      >
        <Icon
          ios={item.isChecked ? "checkmark.circle.fill" : "circle"}
          android={item.isChecked ? "check_circle" : "radio_button_unchecked"}
          size={CHECK_SIZE}
          color={item.isChecked ? theme.primary : theme.textTertiary}
          scaling="text"
          maxFontSizeMultiplier={ChevronMaxFontScale}
          testID={`tasks-hub-check-icon-${item.uuid}`}
        />
        <ThemedText
          tone={item.isChecked ? "secondary" : "primary"}
          style={[styles.content, item.isChecked && styles.struck]}
          testID={`tasks-hub-content-${item.uuid}`}
        >
          {item.content}
        </ThemedText>
      </Pressable>
      <Pressable
        accessibilityRole="link"
        accessibilityLabel={t("tasksHub.task.ownerLabel", {
          owner: ownerText,
        })}
        accessibilityHint={t("tasksHub.task.ownerHint")}
        onPress={() => router.push(eventRoute(owner.id))}
        hitSlop={Spacing.one}
        android_ripple={ripple}
        style={({ pressed }) => [
          styles.ownerLink,
          pressed && !android && styles.pressed,
        ]}
        testID={`tasks-hub-owner-${item.uuid}`}
      >
        <View style={styles.owner}>
          <ColorDot color={owner.color} size="small" />
          <ThemedText
            type="footnote"
            tone="secondary"
            numberOfLines={2}
            style={styles.ownerText}
          >
            {ownerText}
          </ThemedText>
          {/* A disclosure chevron is an iOS idiom; M3 rows carry none. */}
          <Icon
            ios="chevron.right"
            size={IconSize.small}
            color={theme.textTertiary}
            scaling="text"
            maxFontSizeMultiplier={ChevronMaxFontScale}
          />
        </View>
      </Pressable>
    </ListCell>
  )
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: ListGeometry.leadingGap - Spacing.one,
  },
  content: { flex: 1 },
  struck: { textDecorationLine: "line-through" },
  ownerLink: {
    marginTop: Spacing.one,
    marginStart: CHECK_SIZE + ListGeometry.leadingGap - Spacing.one,
  },
  owner: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.two,
  },
  ownerText: { flexShrink: 1 },
  pressed: { opacity: StateOpacity.pressed },
})
