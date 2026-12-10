import type { ComponentRef } from "react"
import { useTranslation } from "react-i18next"
import {
  Platform,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native"

import { ThemedText } from "@/design"
import {
  HOURS_COLUMN_WIDTH,
  type PageAllDayTileV1,
  type PageColumnV1,
  type PageIndex,
  type PagePresentationV1,
} from "@/features/calendar/data"
import { useColorScheme } from "@/hooks/use-color-scheme"
import { StateOpacity, useTheme } from "@/theme"

import { PagerSlot, type PagerSlotSource } from "./owned-calendar-pager-slot"
import { pagingLog } from "./owned-calendar-paging-log"

const DAY_NUMBER_RATIO = 20 / 32
/** All-day rows a column shows before the last one becomes a "+N" pill. */
export const ALL_DAY_MAX_ROWS = 2
const ALL_DAY_FONT_SIZE = 11
const ALL_DAY_MAX_FONT_SCALE = 1.25
const ALL_DAY_ROW_GAP = 2
const ALL_DAY_LANE_PADDING = 2
const ALL_DAY_STRIPE_WIDTH = 2

/** The all-day rows a column shows: every tile, or the first ones and a "+N" overflow. */
export function allDayColumnLayout(tiles: readonly PageAllDayTileV1[]): {
  visible: readonly PageAllDayTileV1[]
  overflow: number
} {
  if (tiles.length <= ALL_DAY_MAX_ROWS) return { visible: tiles, overflow: 0 }
  const visible = tiles.slice(0, ALL_DAY_MAX_ROWS - 1)
  return { visible, overflow: tiles.length - visible.length }
}

/**
 * The lane's row count for the mounted pages: the busiest column across every
 * mounted page, capped. Sized across the window, not the settled page, so a
 * swipe never clips the incoming page's pills or resizes the header mid-pan;
 * a stretch of timed-only pages collapses the lane to zero.
 */
export function allDayLaneRows(pages: readonly HeaderPage[]): number {
  let rows = 0
  for (const page of pages)
    for (const column of page.presentation.columns)
      rows = Math.max(
        rows,
        Math.min(column.allDayTiles.length, ALL_DAY_MAX_ROWS),
      )
  return rows
}

function allDayRowHeight(fontScale: number) {
  return (
    Math.ceil(
      (ALL_DAY_FONT_SIZE + 3) * Math.min(fontScale, ALL_DAY_MAX_FONT_SCALE),
    ) + 4
  )
}

export type HeaderPage = {
  presentation: PagePresentationV1
  index: PageIndex
  committed: boolean
}

export function OwnedCalendarDateHeader({
  registerHeading,
  pages,
  slotSource,
  heading,
  controlSymbol,
  previousPageLabel,
  nextPageLabel,
  onAccessiblePageRequest,
  todayKey,
  todayLabel,
  onAllDayPress,
  onAllDayOverflow,
}: {
  registerHeading: (
    dateKey: string,
    node: ComponentRef<typeof View>,
  ) => () => void
  pages: readonly HeaderPage[]
  slotSource: PagerSlotSource
  heading: string
  controlSymbol: string
  previousPageLabel: string
  nextPageLabel: string
  onAccessiblePageRequest: (direction: -1 | 1) => void
  todayKey: string
  todayLabel: string
  onAllDayPress: (uid: string) => void
  onAllDayOverflow: (tiles: readonly PageAllDayTileV1[]) => void
}) {
  const theme = useTheme()
  const { fontScale } = useWindowDimensions()
  const laneRows = allDayLaneRows(pages)
  const rowHeight = allDayRowHeight(fontScale)
  const laneHeight =
    laneRows === 0
      ? 0
      : laneRows * rowHeight +
        (laneRows - 1) * ALL_DAY_ROW_GAP +
        2 * ALL_DAY_LANE_PADDING
  return (
    <View
      testID="owned-calendar-date-header"
      style={[
        styles.dateHeader,
        {
          backgroundColor: theme.backgroundElement,
          borderColor: theme.separator,
          // The weekday label caps at 1.2× (maxFontSizeMultiplier), so the
          // strip never grows past what its text can actually use.
          minHeight:
            Math.max(56, 40 + 13 * Math.min(fontScale, 1.2)) + laneHeight,
        },
      ]}
    >
      <View
        testID="owned-calendar-page-control"
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={heading}
        accessibilityActions={[
          { name: "decrement", label: previousPageLabel },
          { name: "increment", label: nextPageLabel },
        ]}
        onAccessibilityAction={({ nativeEvent }) => {
          if (nativeEvent.actionName === "increment") onAccessiblePageRequest(1)
          if (nativeEvent.actionName === "decrement")
            onAccessiblePageRequest(-1)
        }}
        style={[styles.dateHeaderGutter, { borderColor: theme.separator }]}
      >
        <ThemedText
          accessible={false}
          maxFontSizeMultiplier={1}
          style={styles.pageControlIcon}
        >
          {controlSymbol}
        </ThemedText>
      </View>
      <View
        testID="owned-calendar-date-header-viewport"
        style={styles.dateHeaderViewport}
      >
        <View
          testID="owned-calendar-date-header-strip"
          // box-none, not none: the strip takes no touches itself, but VoiceOver
          // Explore-by-Touch must still hit-test the day headings inside it.
          pointerEvents="box-none"
          style={styles.dateHeaderStrip}
        >
          {pages.map((page) => (
            <PagerSlot
              key={page.presentation.pageKey}
              source={slotSource}
              index={page.index}
            >
              <HeaderSlot
                presentation={page.presentation}
                width={slotSource.pageWidth}
                committed={page.committed}
                todayKey={todayKey}
                todayLabel={todayLabel}
                registerHeading={registerHeading}
                laneHeight={laneHeight}
                rowHeight={rowHeight}
                onAllDayPress={onAllDayPress}
                onAllDayOverflow={onAllDayOverflow}
              />
            </PagerSlot>
          ))}
        </View>
      </View>
    </View>
  )
}

function HeaderSlot({
  presentation,
  width,
  committed,
  todayKey,
  todayLabel,
  registerHeading,
  laneHeight,
  rowHeight,
  onAllDayPress,
  onAllDayOverflow,
}: {
  presentation: PagePresentationV1
  width: number
  committed: boolean
  todayKey: string
  todayLabel: string
  registerHeading: (
    dateKey: string,
    node: ComponentRef<typeof View>,
  ) => () => void
  laneHeight: number
  rowHeight: number
  onAllDayPress: (uid: string) => void
  onAllDayOverflow: (tiles: readonly PageAllDayTileV1[]) => void
}) {
  const theme = useTheme()
  const colorScheme = useColorScheme()
  pagingLog.render("slot")
  const dateColor = colorScheme === "dark" ? theme.textSecondary : theme.text
  const weekdayFontSize = Math.min(
    11,
    Math.max(8, (width / presentation.columns.length - 8) * 0.75),
  )
  const badgeSize = Math.min(
    32,
    Math.max(24, width / presentation.columns.length - 2),
  )
  return (
    <View
      testID={`owned-calendar-date-header-slot-${presentation.pageKey}`}
      accessible={false}
      accessibilityElementsHidden={!committed}
      importantForAccessibility={committed ? "auto" : "no-hide-descendants"}
      style={styles.dateHeaderSlotStack}
    >
      <View style={styles.dateHeaderSlot}>
        {presentation.columns.map((column) => {
          const isToday = column.key === todayKey
          return (
            <View
              ref={(node) =>
                committed && node !== null
                  ? registerHeading(column.key, node)
                  : undefined
              }
              key={column.key}
              testID={`owned-calendar-date-${column.key}`}
              accessible={committed}
              accessibilityRole={committed ? "header" : undefined}
              accessibilityLabel={
                isToday
                  ? `${column.header.label}, ${todayLabel}`
                  : column.header.label
              }
              style={styles.dateHeaderCell}
            >
              <ThemedText
                accessible={false}
                numberOfLines={1}
                maxFontSizeMultiplier={1.2}
                style={[
                  styles.weekdayLabel,
                  {
                    color: isToday ? theme.actionText : dateColor,
                    fontSize: weekdayFontSize,
                    lineHeight: weekdayFontSize + 2,
                  },
                ]}
              >
                {column.header.narrowWeekday}
              </ThemedText>
              <View
                accessible={false}
                style={[
                  styles.dateBadge,
                  {
                    width: badgeSize,
                    height: badgeSize,
                    borderRadius: badgeSize / 2,
                  },
                  isToday && { backgroundColor: theme.primary },
                ]}
              >
                <ThemedText
                  accessible={false}
                  numberOfLines={1}
                  maxFontSizeMultiplier={1}
                  style={[
                    styles.dayNumber,
                    {
                      color: isToday ? theme.background : dateColor,
                      // 20pt in the full 32pt badge; a split-screen week shrinks
                      // the badge, and the numeral shrinks with it.
                      fontSize: Math.round(badgeSize * DAY_NUMBER_RATIO),
                    },
                  ]}
                >
                  {column.header.dayOfMonth}
                </ThemedText>
              </View>
            </View>
          )
        })}
      </View>
      {laneHeight > 0 && (
        <View
          testID={`owned-calendar-all-day-lane-${presentation.pageKey}`}
          style={[styles.allDayLane, { height: laneHeight }]}
        >
          {presentation.columns.map((column) => (
            <AllDayColumn
              key={column.key}
              column={column}
              committed={committed}
              rowHeight={rowHeight}
              onAllDayPress={onAllDayPress}
              onAllDayOverflow={onAllDayOverflow}
            />
          ))}
        </View>
      )}
    </View>
  )
}

function AllDayColumn({
  column,
  committed,
  rowHeight,
  onAllDayPress,
  onAllDayOverflow,
}: {
  column: PageColumnV1
  committed: boolean
  rowHeight: number
  onAllDayPress: (uid: string) => void
  onAllDayOverflow: (tiles: readonly PageAllDayTileV1[]) => void
}) {
  const { t } = useTranslation()
  const theme = useTheme()
  const { visible, overflow } = allDayColumnLayout(column.allDayTiles)
  const ios = Platform.OS === "ios"
  return (
    <View style={styles.allDayColumn}>
      {visible.map((tile) => (
        <Pressable
          key={tile.key}
          testID={`owned-calendar-all-day-${column.key}-${tile.identity.uid}`}
          // Only the settled page is interactive and announced; the others
          // only paint, as the timed tiles do.
          disabled={!committed}
          accessible={committed}
          accessibilityRole={committed ? "button" : undefined}
          accessibilityLabel={committed ? tile.accessibilityLabel : undefined}
          accessibilityHint={committed ? t("calendar.event.hint") : undefined}
          onPress={() => onAllDayPress(tile.identity.uid)}
          android_ripple={
            ios ? undefined : { color: theme.ripple, foreground: true }
          }
          style={({ pressed }) => [
            styles.allDayPill,
            {
              height: rowHeight,
              backgroundColor: tile.appearance.surface,
              borderColor: tile.appearance.outline,
              borderWidth: tile.appearance.increasedContrast ? 1 : 0,
            },
            // A span crossing the column edge reads as one bar.
            tile.continuesBefore && styles.allDayContinuesBefore,
            tile.continuesAfter && styles.allDayContinuesAfter,
            ios && pressed && { opacity: StateOpacity.pressed },
          ]}
        >
          {!tile.continuesBefore && (
            <View
              style={[
                styles.allDayStripe,
                { backgroundColor: tile.appearance.accent },
              ]}
            />
          )}
          <ThemedText
            accessible={false}
            numberOfLines={1}
            ellipsizeMode="tail"
            maxFontSizeMultiplier={ALL_DAY_MAX_FONT_SCALE}
            style={[styles.allDayText, { color: tile.appearance.foreground }]}
          >
            {tile.title}
          </ThemedText>
        </Pressable>
      ))}
      {overflow > 0 && (
        <Pressable
          testID={`owned-calendar-all-day-more-${column.key}`}
          disabled={!committed}
          accessible={committed}
          accessibilityRole={committed ? "button" : undefined}
          accessibilityLabel={
            committed
              ? t("calendar.allDay.moreLabel", { count: overflow })
              : undefined
          }
          accessibilityHint={
            committed ? t("calendar.event.chooser.hint") : undefined
          }
          onPress={() => onAllDayOverflow(column.allDayTiles)}
          android_ripple={
            ios ? undefined : { color: theme.ripple, foreground: true }
          }
          style={({ pressed }) => [
            styles.allDayPill,
            styles.allDayMore,
            { height: rowHeight, backgroundColor: theme.backgroundSelected },
            ios && pressed && { opacity: StateOpacity.pressed },
          ]}
        >
          <ThemedText
            accessible={false}
            numberOfLines={1}
            maxFontSizeMultiplier={ALL_DAY_MAX_FONT_SCALE}
            style={[styles.allDayText, { color: theme.text }]}
          >
            {t("calendar.allDay.more", { count: overflow })}
          </ThemedText>
        </Pressable>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  dateHeader: {
    minHeight: 56,
    flexDirection: "row",
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  dateHeaderGutter: {
    width: HOURS_COLUMN_WIDTH,
    minHeight: 56,
    borderRightWidth: StyleSheet.hairlineWidth,
    alignItems: "center",
    justifyContent: "center",
  },
  pageControlIcon: { fontSize: 17, fontWeight: "600" },
  dateHeaderViewport: { flex: 1, overflow: "hidden" },
  dateHeaderStrip: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
  dateHeaderSlotStack: { flex: 1 },
  dateHeaderSlot: { flex: 1, flexDirection: "row" },
  allDayLane: {
    flexDirection: "row",
    paddingVertical: ALL_DAY_LANE_PADDING,
  },
  allDayColumn: {
    flex: 1,
    minWidth: 0,
    gap: ALL_DAY_ROW_GAP,
    paddingHorizontal: 1,
  },
  allDayPill: {
    flexDirection: "row",
    alignItems: "center",
    overflow: "hidden",
    borderRadius: 3,
    paddingHorizontal: 3,
    paddingStart: 3 + ALL_DAY_STRIPE_WIDTH,
  },
  allDayContinuesBefore: {
    borderTopLeftRadius: 0,
    borderBottomLeftRadius: 0,
    marginStart: -1,
    paddingStart: 3,
  },
  allDayContinuesAfter: {
    borderTopRightRadius: 0,
    borderBottomRightRadius: 0,
    marginEnd: -1,
  },
  allDayStripe: {
    position: "absolute",
    start: 0,
    top: 0,
    bottom: 0,
    width: ALL_DAY_STRIPE_WIDTH,
  },
  allDayMore: { justifyContent: "center", paddingStart: 3 },
  allDayText: {
    flexShrink: 1,
    fontSize: ALL_DAY_FONT_SIZE,
    lineHeight: ALL_DAY_FONT_SIZE + 3,
    fontWeight: 600,
    includeFontPadding: false,
  },
  dateHeaderCell: {
    flex: 1,
    minWidth: 0,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 4,
  },
  weekdayLabel: {
    maxWidth: "100%",
    fontSize: 11,
    lineHeight: 13,
    fontWeight: 500,
  },
  dayNumber: {
    width: "100%",
    height: "100%",
    fontSize: 20,
    fontWeight: 700,
    textAlign: "center",
    textAlignVertical: "center",
    includeFontPadding: false,
  },
  dateBadge: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
})
