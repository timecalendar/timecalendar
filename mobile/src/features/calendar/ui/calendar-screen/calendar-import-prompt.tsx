import { type ReactNode, useState } from "react"
import { useTranslation } from "react-i18next"
import { Platform, Pressable, StyleSheet, View } from "react-native"
import Animated, {
  FadeInDown,
  FadeOutDown,
  ReduceMotion,
  useReducedMotion,
} from "react-native-reanimated"

import { GlassSurface, TabBarOverlay } from "@/components/chrome"
import { Button, haptics, Icon, ThemedText } from "@/design"
import { useErrorAnnouncement } from "@/hooks/use-error-announcement"
import {
  IconSize,
  MinTouchTarget,
  Motion,
  Radii,
  ResponsiveContentWidths,
  Spacing,
  StateOpacity,
  useIsAccessibilityTextSize,
  useTheme,
} from "@/theme"

const BADGE_SIZE = 36
// Concentric with the iOS 26 floating tab bar under it; Material keeps its
// medium card shape.
const CARD_RADIUS = Platform.select({ ios: 20, default: Radii.large })
// The visible dismiss control; its hit area still reaches the touch minimum.
const DISMISS_SIZE = Platform.select({ ios: 28, default: 40 })
const DISMISS_SLOP = (MinTouchTarget - DISMISS_SIZE) / 2

/**
 * The Calendar's no-timetable prompt: one compact card docked just above the
 * tab bar. It overlays the calendar and never joins its flow, so the weekday
 * strip stays pinned under the navigation bar and the grid keeps the full
 * screen whether the card shows or not.
 *
 * The card takes the page's `floatingAction` slot while it shows: on Android
 * the Add FAB steps aside so two floating elements never compete, and returns
 * as soon as the card is dismissed or a calendar exists. (iOS has no FAB; its
 * Add lives in the header.)
 *
 * `active` while no calendar exists. A dismissal lasts as long as that holds:
 * adding a calendar unmounts the prompt with its dismissal, so removing them
 * all later offers the import again.
 */
export function CalendarImportPrompt({
  active,
  onImport,
  floatingAction,
}: {
  active: boolean
  onImport: () => void
  floatingAction: ReactNode
}) {
  return active ? (
    <DismissibleImportPrompt
      onImport={onImport}
      floatingAction={floatingAction}
    />
  ) : (
    floatingAction
  )
}

function DismissibleImportPrompt({
  onImport,
  floatingAction,
}: {
  onImport: () => void
  floatingAction: ReactNode
}) {
  const [dismissed, setDismissed] = useState(false)
  const dismiss = () => {
    haptics.selection()
    setDismissed(true)
  }
  return (
    <>
      <TabBarOverlay testID="calendar-import-prompt-lane">
        {dismissed ? null : (
          <ImportCard onImport={onImport} onDismiss={dismiss} />
        )}
      </TabBarOverlay>
      {dismissed ? floatingAction : null}
    </>
  )
}

function ImportCard({
  onImport,
  onDismiss,
}: {
  onImport: () => void
  onDismiss: () => void
}) {
  const { t } = useTranslation()
  const theme = useTheme()
  // At accessibility text sizes the copy needs the card's width, so the
  // action moves under it instead of squeezing it to a word per line.
  const largeText = useIsAccessibilityTextSize()
  const reduceMotion = useReducedMotion()
  const ios = Platform.OS === "ios"
  const title = t("calendar.importPrompt.title")
  const caption = t("calendar.importPrompt.caption")
  const summary = `${title}. ${caption}`
  // Spoken once on arrival (VoiceOver); TalkBack reads the polite live region.
  useErrorAnnouncement(summary, { key: "calendar-import-prompt" })
  const importAction = (
    <Button
      variant="filled"
      size="small"
      shape="capsule"
      label={t("calendar.importPrompt.action")}
      accessibilityLabel={t("calendar.importPrompt.actionLabel")}
      accessibilityHint={t("calendar.importPrompt.hint")}
      onPress={onImport}
      testID="calendar-import-prompt-import"
      style={largeText ? styles.stackedAction : undefined}
    />
  )
  return (
    <Animated.View
      testID="calendar-import-prompt"
      // No entering animation at all under reduced motion: Reanimated mounts
      // the card at opacity 0 and, on Android, can then lose the single frame
      // that shows it (software-mansion/react-native-reanimated#12021). The
      // Add button is hidden meanwhile, so nothing would be left to tap.
      {...(reduceMotion
        ? null
        : { entering: FadeInDown.duration(Motion.base) })}
      exiting={FadeOutDown.duration(Motion.fast).reduceMotion(
        ReduceMotion.System,
      )}
      style={styles.slot}
    >
      <GlassSurface
        style={[
          styles.card,
          // Material's elevated card fill; iOS keeps the glass (or its opaque
          // raised fallback) from GlassSurface.
          ios ? null : { backgroundColor: theme.backgroundElement },
        ]}
      >
        <View style={styles.row}>
          <View
            style={[styles.badge, { backgroundColor: theme.primarySoft }]}
            testID="calendar-import-prompt-badge"
          >
            <Icon
              ios="calendar.badge.plus"
              android="calendar_add_on"
              size={IconSize.large}
              color={theme.onPrimarySoft}
              scaling="fixed"
            />
          </View>
          <View style={styles.copy}>
            <View
              accessible
              accessibilityLabel={summary}
              accessibilityLiveRegion={ios ? undefined : "polite"}
              testID="calendar-import-prompt-copy"
            >
              <ThemedText type="label">{title}</ThemedText>
              <ThemedText type="footnote" tone="secondary">
                {caption}
              </ThemedText>
            </View>
            {largeText ? importAction : null}
          </View>
          {largeText ? null : importAction}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("calendar.importPrompt.dismiss")}
            hitSlop={DISMISS_SLOP}
            onPress={onDismiss}
            android_ripple={
              ios
                ? undefined
                : {
                    color: theme.ripple,
                    borderless: true,
                    radius: MinTouchTarget / 2,
                  }
            }
            style={({ pressed }) => [
              styles.dismiss,
              ios && pressed ? styles.pressed : null,
            ]}
            testID="calendar-import-prompt-dismiss"
          >
            <Icon
              ios="xmark"
              android="close"
              iosWeight="semibold"
              size={ios ? IconSize.small : IconSize.large}
              color={theme.textSecondary}
              scaling="fixed"
            />
          </Pressable>
        </View>
      </GlassSurface>
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  slot: {
    alignSelf: "center",
    width: "100%",
    maxWidth: ResponsiveContentWidths.readable,
    paddingHorizontal: Spacing.four,
  },
  card: { borderRadius: CARD_RADIUS, borderCurve: "continuous" },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.two,
    paddingStart: Spacing.twoHalf,
    paddingEnd: Spacing.two,
    paddingVertical: Spacing.twoHalf,
  },
  badge: {
    width: BADGE_SIZE,
    height: BADGE_SIZE,
    marginEnd: Spacing.one,
    borderRadius: Radii.medium,
    borderCurve: "continuous",
    alignItems: "center",
    justifyContent: "center",
  },
  copy: { flex: 1, gap: Spacing.two },
  stackedAction: { alignSelf: "flex-start" },
  dismiss: {
    width: DISMISS_SIZE,
    height: DISMISS_SIZE,
    borderRadius: DISMISS_SIZE / 2,
    alignItems: "center",
    justifyContent: "center",
  },
  pressed: { opacity: StateOpacity.pressed },
})
