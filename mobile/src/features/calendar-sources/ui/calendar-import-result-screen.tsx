import { router, Stack, useLocalSearchParams } from "expo-router"
import { useEffect } from "react"
import { useTranslation } from "react-i18next"
import { BackHandler, ScrollView, StyleSheet, View } from "react-native"
import Animated, { FadeIn, ReduceMotion, ZoomIn } from "react-native-reanimated"

import {
  AdaptiveContent,
  Button,
  haptics,
  Icon,
  RootPage,
  ThemedText,
} from "@/design"
import { ClassRemindersOptInCard } from "@/features/class-reminders/ui"
import { Motion, Spacing, useTheme } from "@/theme"
import { useHoldOtaReload } from "@/updates"

import { ImportProgressView } from "./import-progress-view"
import {
  type CalendarImportResultPhase,
  useCalendarImportResult,
} from "./use-calendar-import-result"

const SYMBOL_SIZE = 72

// The terminal step of an import: a headerless confirmation that replaced the
// spent onboarding journey (showImportResult). It has no way back — the swipe
// is off (gestureEnabled: false, here and on the root route) and Android's Back
// finishes like the primary action instead of leaving the student on whatever
// sat under the journey (G3-C7).
//
// The outcome is a large symbol — a green check when the events loaded, a
// warning when the calendar was added but its events could not load yet — with
// the matching notification haptic. The symbol and copy fade in under the
// system Reduce Motion setting (ReduceMotion.System snaps them).
export default function CalendarImportResultScreen() {
  useHoldOtaReload()
  const { t } = useTranslation()
  const { outcome, calendar } = useLocalSearchParams<{
    outcome?: string
    calendar?: string
  }>()
  const { phase: loadPhase, retry } = useCalendarImportResult(calendar)
  // The missing calendar came back by itself, with its classes: nothing was added, and
  // nothing failed for the student when this refresh does.
  const availableAgain = outcome === "availableAgain"
  const phase = availableAgain && loadPhase === "failed" ? "success" : loadPhase
  const openCalendar = () => router.dismissTo("/calendar")

  useEffect(() => {
    const subscription = BackHandler.addEventListener(
      "hardwareBackPress",
      () => {
        router.dismissTo("/calendar")
        return true
      },
    )
    return () => subscription.remove()
  }, [])

  useOutcomeHaptic(phase)

  return (
    <>
      <Stack.Screen options={{ headerShown: false, gestureEnabled: false }} />
      {phase === "loading" ? (
        <ImportProgressView
          testID="calendar-import-result-loading"
          message={t("calendarImport.result.loading")}
        />
      ) : (
        <ImportOutcome
          succeeded={phase === "success"}
          availableAgain={availableAgain}
          onOpenCalendar={openCalendar}
          onRetry={retry}
        />
      )}
    </>
  )
}

// One haptic per settled outcome: a retry that settles again plays again.
function useOutcomeHaptic(phase: CalendarImportResultPhase) {
  useEffect(() => {
    if (phase === "success") haptics.success()
    else if (phase === "failed") haptics.warning()
  }, [phase])
}

type ImportOutcomeProps = {
  succeeded: boolean
  availableAgain: boolean
  onOpenCalendar: () => void
  onRetry: () => void
}

function ImportOutcome({
  succeeded,
  availableAgain,
  onOpenCalendar,
  onRetry,
}: ImportOutcomeProps) {
  const { t } = useTranslation()
  const theme = useTheme()
  const text = availableAgain
    ? "availableAgain"
    : succeeded
      ? "success"
      : "failure"
  const title = t(`calendarImport.result.${text}Title`)
  const body = t(`calendarImport.result.${text}Body`)

  return (
    <RootPage testID="calendar-import-result" lane="fullBleed">
      {() => (
        <View style={styles.fill}>
          <ScrollView
            testID="calendar-import-result-scroll"
            style={styles.fill}
            contentContainerStyle={styles.scroll}
          >
            <AdaptiveContent
              testID="calendar-import-result-message"
              lane="readable"
              contentContainerStyle={styles.message}
            >
              <Animated.View
                entering={ZoomIn.duration(Motion.base).reduceMotion(
                  ReduceMotion.System,
                )}
              >
                <Icon
                  testID={
                    succeeded
                      ? "calendar-import-result-success-symbol"
                      : "calendar-import-result-warning-symbol"
                  }
                  ios={
                    succeeded
                      ? "checkmark.circle.fill"
                      : "exclamationmark.triangle.fill"
                  }
                  android={succeeded ? "check_circle" : "error_outline"}
                  size={SYMBOL_SIZE}
                  color={succeeded ? theme.positive : theme.error}
                  scaling="fixed"
                />
              </Animated.View>
              <Animated.View
                accessible
                accessibilityRole="text"
                accessibilityLabel={`${title}. ${body}`}
                accessibilityLiveRegion="polite"
                entering={FadeIn.duration(Motion.base).reduceMotion(
                  ReduceMotion.System,
                )}
                style={styles.copy}
              >
                <ThemedText type="title" style={styles.centered}>
                  {title}
                </ThemedText>
                <ThemedText tone="secondary" style={styles.centered}>
                  {body}
                </ThemedText>
              </Animated.View>
            </AdaptiveContent>
            {/* The one-time, opt-in class-reminder offer (renders nothing
                once answered or when reminders are already on). */}
            {succeeded ? (
              <AdaptiveContent
                testID="calendar-import-result-reminders"
                lane="readable"
                contentContainerStyle={styles.reminders}
              >
                <ClassRemindersOptInCard />
              </AdaptiveContent>
            ) : null}
          </ScrollView>

          <AdaptiveContent
            testID="calendar-import-result-actions"
            lane="readable"
            contentContainerStyle={styles.actions}
          >
            {succeeded ? (
              <Button
                variant="filled"
                size="large"
                testID="calendar-import-result-calendar"
                label={t("calendarImport.action.viewCalendar")}
                onPress={onOpenCalendar}
              />
            ) : (
              <>
                <Button
                  variant="filled"
                  size="large"
                  testID="calendar-import-result-retry"
                  label={t("calendarImport.action.retry")}
                  onPress={onRetry}
                />
                <Button
                  variant="text"
                  testID="calendar-import-result-continue"
                  label={t("calendarImport.action.continue")}
                  onPress={onOpenCalendar}
                />
              </>
            )}
          </AdaptiveContent>
        </View>
      )}
    </RootPage>
  )
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  scroll: {
    flexGrow: 1,
    justifyContent: "center",
    paddingVertical: Spacing.five,
  },
  message: {
    alignItems: "center",
    gap: Spacing.four,
  },
  copy: { gap: Spacing.two },
  reminders: { paddingTop: Spacing.five },
  centered: { textAlign: "center" },
  actions: {
    gap: Spacing.two,
    paddingTop: Spacing.three,
    paddingBottom: Spacing.four,
  },
})
