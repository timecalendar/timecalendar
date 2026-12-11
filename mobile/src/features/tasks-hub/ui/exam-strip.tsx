import { router } from "expo-router"
import { useTranslation } from "react-i18next"
import { Pressable, ScrollView, StyleSheet, View } from "react-native"

import {
  Badge,
  type BadgeTone,
  ListCell,
  ListSectionHeader,
  StatusView,
  ThemedText,
} from "@/design"
import {
  type AppLocale,
  displayEventTitle,
  eventRoute,
  formatClockTime,
} from "@/features/calendar/data"
import {
  type Countdown,
  countdownLabel,
  formatShortDay,
  joinDot,
  type UpcomingExam,
} from "@/features/tasks-hub/data"
import { Spacing, StateOpacity } from "@/theme"

// The exam countdown strip: a horizontal row of grouped tiles, soonest first,
// each a single link to the exam's details. A tile reads
// "J-3 · Partiel BDD · Lun 14 · 08:30 · Hall C" to assistive tech.

const TILE_WIDTH = 216

function countdownTone(countdown: Countdown): BadgeTone {
  if (countdown.kind === "today") return "destructive"
  if (countdown.kind === "tomorrow") return "brand"
  return countdown.days <= 3 ? "informational" : "neutral"
}

export function useCountdownText() {
  const { t } = useTranslation()
  return (countdown: Countdown) => {
    const label = countdownLabel(countdown)
    const short =
      label.key === "tasksHub.countdown.days"
        ? t(label.key, { count: label.count })
        : t(label.key)
    const spoken =
      countdown.kind === "days"
        ? t("tasksHub.countdown.daysLabel", { count: countdown.days })
        : short
    return { short, spoken }
  }
}

export interface ExamStripProps {
  exams: readonly UpcomingExam[]
  now: Date
  locale: AppLocale
  zone: string
  uses24HourClock: boolean | null
}

export function ExamStrip({
  exams,
  now,
  locale,
  zone,
  uses24HourClock,
}: ExamStripProps) {
  const { t } = useTranslation()
  const countdownText = useCountdownText()

  return (
    <View testID="tasks-hub-exams" style={styles.section}>
      <ListSectionHeader
        title={t("tasksHub.exams.title")}
        testID="tasks-hub-exams-title"
      />
      {exams.length === 0 ? (
        <ListCell testID="tasks-hub-exams-empty-cell">
          <StatusView
            kind="empty"
            presentation="inline"
            symbol={{ ios: "graduationcap", android: "school" }}
            title={t("tasksHub.exams.empty.title")}
            caption={t("tasksHub.exams.empty.caption")}
            testID="tasks-hub-exams-empty"
          />
        </ListCell>
      ) : (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.strip}
          testID="tasks-hub-exams-strip"
        >
          {exams.map(({ event, countdown }) => {
            const title = displayEventTitle(
              event.title,
              t("calendar.event.noTitle"),
            )
            // The tile always names the day, today included.
            const whenText = joinDot([
              formatShortDay(event, locale, zone),
              event.allDay
                ? t("calendar.allDay")
                : formatClockTime(
                    event.startsAt,
                    locale,
                    zone,
                    uses24HourClock,
                  ),
            ])
            const { short, spoken } = countdownText(countdown)
            return (
              <Pressable
                key={event.id}
                accessibilityRole="link"
                accessibilityLabel={joinDot([
                  spoken,
                  title,
                  whenText,
                  event.location,
                ])}
                accessibilityHint={t("tasksHub.exams.hint")}
                onPress={() => router.push(eventRoute(event.id))}
                style={({ pressed }) => [
                  styles.tile,
                  pressed && styles.pressed,
                ]}
                testID={`tasks-hub-exam-${event.id}`}
              >
                <ListCell
                  testID={`tasks-hub-exam-cell-${event.id}`}
                  style={styles.cell}
                >
                  <View style={styles.tileContent}>
                    <Badge
                      label={short}
                      tone={countdownTone(countdown)}
                      size="small"
                      accessibilityLabel={null}
                      testID={`tasks-hub-exam-countdown-${event.id}`}
                    />
                    <ThemedText type="headline" numberOfLines={2}>
                      {title}
                    </ThemedText>
                    <ThemedText type="footnote" tone="secondary">
                      {whenText}
                    </ThemedText>
                    {event.location ? (
                      <ThemedText
                        type="footnote"
                        tone="secondary"
                        numberOfLines={1}
                      >
                        {event.location}
                      </ThemedText>
                    ) : null}
                  </View>
                </ListCell>
              </Pressable>
            )
          })}
        </ScrollView>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  section: { marginBottom: Spacing.four },
  strip: { gap: Spacing.twoHalf },
  tile: { width: TILE_WIDTH },
  cell: { flexGrow: 1 },
  tileContent: { gap: Spacing.one, alignItems: "flex-start" },
  pressed: { opacity: StateOpacity.pressed },
})
