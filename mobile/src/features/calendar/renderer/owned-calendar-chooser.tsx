import { useTranslation } from "react-i18next"
import {
  Modal,
  Platform,
  Pressable,
  type PressableStateCallbackType,
  ScrollView,
  StyleSheet,
  View,
} from "react-native"

import { ThemedText } from "@/design"
import type { PageTileV1 } from "@/features/calendar/data"
import { useReducedMotion } from "@/hooks/use-reduced-motion"
import { MinTouchTarget, Spacing, StateOpacity, useTheme } from "@/theme"

/** The dialog never stretches across an iPad landscape page. */
export const EVENT_CHOOSER_MAX_WIDTH = 440

/** iOS dims a pressed option; Android shows the ripple instead. */
export function chooserOptionStyle(pressed: boolean, ios: boolean) {
  return [
    styles.option,
    ios && pressed ? { opacity: StateOpacity.pressed } : null,
  ]
}

/** What the chooser lists: a timed conflict's tiles, or an all-day overflow. */
export type ChooserTile = Pick<
  PageTileV1,
  "key" | "identity" | "accessibilityLabel"
>

/** One chooser for every page: the events behind a crowded conflict target. */
export function EventChooser({
  tiles,
  onChoose,
  onClose,
}: {
  tiles: readonly ChooserTile[] | null
  onChoose: (uid: string) => void
  onClose: () => void
}) {
  const { t } = useTranslation()
  const theme = useTheme()
  const reduceMotion = useReducedMotion()
  const ios = Platform.OS === "ios"
  const ripple = ios ? undefined : { color: theme.ripple, foreground: true }
  const pressedStyle = ({ pressed }: PressableStateCallbackType) =>
    chooserOptionStyle(pressed, ios)

  return (
    <Modal
      testID="owned-calendar-event-chooser-modal"
      visible={tiles !== null}
      transparent
      animationType={reduceMotion ? "none" : "fade"}
      onRequestClose={onClose}
    >
      <View style={styles.root}>
        {/* Tapping outside dismisses, as every platform dialog does. Hidden
            from assistive tech: the Cancel button is the accessible exit. */}
        <Pressable
          testID="owned-calendar-event-chooser-backdrop"
          accessible={false}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          onPress={onClose}
          style={[StyleSheet.absoluteFill, { backgroundColor: theme.scrim }]}
        />
        <View
          testID="owned-calendar-event-chooser"
          accessibilityViewIsModal
          accessibilityLabel={t("calendar.event.chooser.title")}
          style={[styles.dialog, { backgroundColor: theme.backgroundElement }]}
        >
          <ThemedText type="subtitle" accessibilityRole="header">
            {t("calendar.event.chooser.title")}
          </ThemedText>
          {/* flexGrow 0: the list hugs its content and scrolls only once the
              dialog hits its max height (many events, large text). */}
          <ScrollView
            testID="owned-calendar-event-chooser-options"
            style={styles.options}
          >
            {tiles?.map((tile) => (
              <Pressable
                key={tile.key}
                accessibilityRole="button"
                accessibilityLabel={tile.accessibilityLabel}
                onPress={() => onChoose(tile.identity.uid)}
                android_ripple={ripple}
                style={pressedStyle}
              >
                <ThemedText>{tile.accessibilityLabel}</ThemedText>
              </Pressable>
            ))}
          </ScrollView>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("calendar.event.chooser.cancel")}
            onPress={onClose}
            android_ripple={ripple}
            style={pressedStyle}
          >
            <ThemedText>{t("calendar.event.chooser.cancel")}</ThemedText>
          </Pressable>
        </View>
      </View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: Spacing.four,
  },
  dialog: {
    width: "100%",
    maxWidth: EVENT_CHOOSER_MAX_WIDTH,
    maxHeight: "80%",
    borderRadius: 12,
    padding: Spacing.three,
    gap: Spacing.two,
  },
  options: { flexGrow: 0 },
  option: {
    minHeight: MinTouchTarget,
    justifyContent: "center",
    padding: Spacing.two,
  },
})
