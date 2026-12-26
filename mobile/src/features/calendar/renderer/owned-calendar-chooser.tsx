import { Fragment, useState } from "react"
import { useTranslation } from "react-i18next"
import {
  Modal,
  type ModalProps,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from "react-native"
import Animated, { SlideInDown } from "react-native-reanimated"
import { SafeAreaView } from "react-native-safe-area-context"

import {
  PageSurfaceContext,
  SheetCornerRadius,
  useListPalette,
} from "@/components/chrome"
import { haptics, Icon, ThemedText } from "@/design"
import type {
  EventDate,
  PageAllDayTileV1,
  PageTileV1,
} from "@/features/calendar/data"
import { useReducedMotion } from "@/hooks/use-reduced-motion"
import { MinTouchTarget, Spacing, StateOpacity, useTheme } from "@/theme"

/** The sheet never stretches across an iPad landscape page. */
export const EVENT_CHOOSER_MAX_WIDTH = 440

/** M3 bottom sheets round their top corners at 28dp; iOS sheets at 24pt. */
const SHEET_RADIUS = Platform.select({ ios: SheetCornerRadius, default: 28 })
/** The inset-grouped card: iOS 26 continuous corners, an M3 large shape. */
const CARD_RADIUS = Platform.select({ ios: 24, default: 16 })
const ACCENT_WIDTH = 4
const CLOSE_SIZE = 30

const CHOOSER_ORIENTATIONS: ModalProps["supportedOrientations"] = [
  "portrait",
  "portrait-upside-down",
  "landscape",
  "landscape-left",
  "landscape-right",
]

/** iOS dims a pressed option; Android shows the ripple instead. */
export function chooserOptionStyle(pressed: boolean, ios: boolean) {
  return [
    styles.option,
    ios && pressed ? { opacity: StateOpacity.pressed } : null,
  ]
}

/**
 * What the chooser lists: a timed conflict's tiles (with their time label), or
 * an all-day overflow (no time label: the row reads "All day").
 */
export type ChooserTile = Pick<
  PageTileV1 | PageAllDayTileV1,
  | "key"
  | "identity"
  | "accessibilityLabel"
  | "title"
  | "location"
  | "canceled"
  | "appearance"
> & { timeLabel?: string | undefined }

/**
 * The events the sheet paints: the modal fades out after `tiles` turns null,
 * so it keeps the last events until it is dismissed, never an empty stub.
 */
export function useRetainedChooserTiles(tiles: readonly ChooserTile[] | null) {
  const [lastTiles, setLastTiles] = useState(tiles)
  if (tiles !== null && tiles !== lastTiles) setLastTiles(tiles)
  return {
    shownTiles: tiles ?? lastTiles,
    onDismiss: () => setLastTiles(null),
  }
}

/**
 * One chooser for every page: the events behind a crowded conflict target,
 * presented as a bottom sheet — an iOS grouped sheet (grabber, 24pt corners,
 * inset-grouped card) or an M3 modal bottom sheet (drag handle, 28dp corners,
 * surfaceContainer rows, edge-to-edge bottom inset).
 */
export function EventChooser({
  tiles,
  onChoose,
  onClose,
}: {
  tiles: readonly ChooserTile[] | null
  onChoose: (date: EventDate) => void
  onClose: () => void
}) {
  const reduceMotion = useReducedMotion()
  const { shownTiles, onDismiss } = useRetainedChooserTiles(tiles)
  return (
    <Modal
      testID="owned-calendar-event-chooser-modal"
      visible={tiles !== null}
      transparent
      // The calendar rotates; a portrait-only modal would force iOS back to
      // portrait under the user. Edge to edge on Android, so the scrim covers
      // the system bars like every other dialog.
      supportedOrientations={CHOOSER_ORIENTATIONS}
      statusBarTranslucent
      navigationBarTranslucent
      animationType={reduceMotion ? "none" : "fade"}
      onRequestClose={onClose}
      onDismiss={onDismiss}
    >
      <PageSurfaceContext.Provider value="grouped">
        <ChooserSheet
          tiles={shownTiles ?? []}
          reduceMotion={reduceMotion === true}
          onChoose={onChoose}
          onClose={onClose}
        />
      </PageSurfaceContext.Provider>
    </Modal>
  )
}

function ChooserSheet({
  tiles,
  reduceMotion,
  onChoose,
  onClose,
}: {
  tiles: readonly ChooserTile[]
  reduceMotion: boolean
  onChoose: (date: EventDate) => void
  onClose: () => void
}) {
  const { t } = useTranslation()
  const theme = useTheme()
  const palette = useListPalette()
  const ios = Platform.OS === "ios"
  // iOS grouped canvas (#F2F2F7 / #000); M3 sheets sit on surfaceContainerLow.
  const canvas = ios ? theme.backgroundGrouped : palette.canvas
  const choose = (date: EventDate) => {
    haptics.selection()
    onChoose(date)
  }

  return (
    <View style={styles.root}>
      {/* Tapping outside dismisses, as every platform sheet does. Hidden from
          assistive tech: the Close button is the accessible exit. */}
      <Pressable
        testID="owned-calendar-event-chooser-backdrop"
        accessible={false}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        onPress={onClose}
        style={[StyleSheet.absoluteFill, { backgroundColor: theme.scrim }]}
      />
      <Animated.View
        {...(reduceMotion ? {} : { entering: SlideInDown.duration(280) })}
        style={styles.sheetSlot}
      >
        <View
          testID="owned-calendar-event-chooser"
          accessibilityViewIsModal
          accessibilityLabel={t("calendar.event.chooser.title")}
          style={[
            styles.sheet,
            {
              backgroundColor: canvas,
              borderTopLeftRadius: SHEET_RADIUS,
              borderTopRightRadius: SHEET_RADIUS,
            },
          ]}
        >
          <Pressable
            testID="owned-calendar-event-chooser-grabber"
            accessible={false}
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            onPress={onClose}
            style={styles.grabberSlot}
          >
            <View
              style={[styles.grabber, { backgroundColor: theme.textTertiary }]}
            />
          </Pressable>
          <View style={styles.header}>
            <ThemedText
              type="sectionTitle"
              accessibilityRole="header"
              numberOfLines={2}
              style={styles.headerTitle}
            >
              {t("calendar.event.chooser.title")}
            </ThemedText>
            <Pressable
              testID="owned-calendar-event-chooser-close"
              accessibilityRole="button"
              accessibilityLabel={t("calendar.event.chooser.close")}
              hitSlop={(MinTouchTarget - CLOSE_SIZE) / 2}
              onPress={onClose}
              android_ripple={
                ios
                  ? undefined
                  : { color: theme.ripple, borderless: true, radius: 20 }
              }
              style={({ pressed }) => [
                styles.close,
                ios
                  ? { backgroundColor: theme.backgroundSelected }
                  : styles.closeAndroid,
                ios && pressed ? { opacity: StateOpacity.pressed } : null,
              ]}
            >
              <Icon
                ios="xmark"
                android="close"
                size={ios ? 13 : 24}
                iosWeight="bold"
                color={ios ? theme.textSecondary : theme.text}
                scaling="fixed"
              />
            </Pressable>
          </View>
          {/* flexGrow 0: the list hugs its content and scrolls only once the
              sheet hits its max height (many events, large text). */}
          <ScrollView
            testID="owned-calendar-event-chooser-options"
            style={styles.options}
            contentContainerStyle={styles.optionsContent}
          >
            <View
              style={[
                styles.card,
                { backgroundColor: palette.surface, borderRadius: CARD_RADIUS },
                ios ? styles.continuous : null,
              ]}
            >
              {tiles.map((tile, index) => (
                <Fragment key={tile.key}>
                  {index > 0 ? (
                    <View
                      style={[
                        styles.separator,
                        { backgroundColor: palette.divider },
                      ]}
                    />
                  ) : null}
                  <ChooserRow
                    tile={tile}
                    ios={ios}
                    ripple={theme.ripple}
                    allDayLabel={t("calendar.allDay")}
                    canceledLabel={t("home.agenda.canceled")}
                    chevronColor={theme.textTertiary}
                    secondaryColor={palette.textSecondary}
                    onPress={() => choose(tile.identity)}
                  />
                </Fragment>
              ))}
            </View>
          </ScrollView>
          {/* Edge to edge: the sheet runs under the home indicator / gesture
              bar and pads its content above it. */}
          <SafeAreaView edges={["bottom"]} style={styles.bottomInset} />
        </View>
      </Animated.View>
    </View>
  )
}

function ChooserRow({
  tile,
  ios,
  ripple,
  allDayLabel,
  canceledLabel,
  chevronColor,
  secondaryColor,
  onPress,
}: {
  tile: ChooserTile
  ios: boolean
  ripple: string
  allDayLabel: string
  canceledLabel: string
  chevronColor: string
  secondaryColor: string
  onPress: () => void
}) {
  const time = tile.timeLabel ?? allDayLabel
  const subtitle = [
    tile.canceled ? canceledLabel : undefined,
    time,
    tile.location,
  ]
    .filter((part) => part !== undefined && part.length > 0)
    .join(", ")
  return (
    <Pressable
      testID={`owned-calendar-event-chooser-option-${tile.key}`}
      accessibilityRole="button"
      accessibilityLabel={tile.accessibilityLabel}
      onPress={onPress}
      android_ripple={ios ? undefined : { color: ripple, foreground: true }}
      style={({ pressed }) => chooserOptionStyle(pressed, ios)}
    >
      <View
        style={[
          styles.accent,
          ios ? styles.continuous : null,
          { backgroundColor: tile.appearance.accent },
        ]}
      />
      <View style={styles.optionText}>
        <ThemedText
          type="label"
          numberOfLines={2}
          style={tile.canceled && [styles.canceled, { color: secondaryColor }]}
        >
          {tile.title}
        </ThemedText>
        <ThemedText
          type="callout"
          numberOfLines={2}
          style={{ color: secondaryColor }}
        >
          {subtitle}
        </ThemedText>
      </View>
      {ios ? (
        <Icon
          ios="chevron.right"
          size={13}
          iosWeight="semibold"
          color={chevronColor}
          scaling="fixed"
        />
      ) : null}
    </Pressable>
  )
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    justifyContent: "flex-end",
    alignItems: "center",
  },
  sheetSlot: {
    width: "100%",
    maxWidth: EVENT_CHOOSER_MAX_WIDTH,
    maxHeight: "80%",
  },
  sheet: {
    width: "100%",
    maxWidth: EVENT_CHOOSER_MAX_WIDTH,
    flexShrink: 1,
  },
  grabberSlot: {
    alignItems: "center",
    paddingTop: Spacing.two,
    paddingBottom: Spacing.one,
  },
  grabber: {
    width: Platform.select({ ios: 36, default: 32 }),
    height: Platform.select({ ios: 5, default: 4 }),
    borderRadius: 3,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.two,
    paddingHorizontal: Spacing.four,
    paddingTop: Spacing.one,
    paddingBottom: Spacing.twoHalf,
  },
  headerTitle: { flex: 1 },
  close: {
    width: CLOSE_SIZE,
    height: CLOSE_SIZE,
    borderRadius: CLOSE_SIZE / 2,
    alignItems: "center",
    justifyContent: "center",
  },
  closeAndroid: { width: 40, height: 40, borderRadius: 20 },
  options: { flexGrow: 0 },
  bottomInset: { paddingTop: Spacing.three },
  optionsContent: { paddingHorizontal: Spacing.three },
  card: { overflow: "hidden" },
  continuous: { borderCurve: "continuous" },
  separator: {
    height: StyleSheet.hairlineWidth,
    marginStart: Spacing.three + ACCENT_WIDTH + Spacing.twoHalf,
  },
  option: {
    minHeight: Platform.select({ ios: 60, default: 72 }),
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.twoHalf,
    paddingVertical: Spacing.twoHalf,
    paddingHorizontal: Spacing.three,
  },
  accent: {
    width: ACCENT_WIDTH,
    alignSelf: "stretch",
    borderRadius: ACCENT_WIDTH / 2,
  },
  optionText: { flex: 1, gap: Spacing.half },
  canceled: { textDecorationLine: "line-through" },
})
