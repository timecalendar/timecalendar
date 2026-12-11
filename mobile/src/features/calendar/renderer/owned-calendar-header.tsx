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
/** Extra vertical touch area the lane's outer rows borrow from its edges. */
const ALL_DAY_VERTICAL_SLOP = 6

export type AllDaySpan = {
  key: string
  tile: PageAllDayTileV1
  startColumn: number
  endColumn: number
  startDayKey: string
  row: number
  continuesBefore: boolean
  continuesAfter: boolean
}

export type AllDayOverflowBadge = {
  columnIndex: number
  column: PageColumnV1
  overflow: number
  row: number
}

/**
 * Packs a page's all-day events into continuous multi-day horizontal bars
 * (up to `ALL_DAY_MAX_ROWS` rows) and per-column `+N` overflow pills.
 */
export function layoutAllDayLane(columns: readonly PageColumnV1[]): {
  spans: readonly AllDaySpan[]
  overflows: readonly AllDayOverflowBadge[]
} {
  const columnCount = columns.length
  if (columnCount === 0) return { spans: [], overflows: [] }

  // Group contiguous appearances of the same event identity across columns.
  type RawSpan = {
    tile: PageAllDayTileV1
    startColumn: number
    endColumn: number
    startDayKey: string
    continuesBefore: boolean
    continuesAfter: boolean
  }
  const rawSpans: RawSpan[] = []
  const activeById = new Map<string, RawSpan>()
  for (let col = 0; col < columnCount; col += 1) {
    const column = columns[col]!
    const seenInCol = new Set<string>()
    for (const tile of column.allDayTiles) {
      const id = `${tile.identity.source}:${tile.identity.uid}`
      seenInCol.add(id)
      const existing = activeById.get(id)
      if (existing !== undefined && existing.endColumn === col - 1) {
        existing.endColumn = col
        existing.continuesAfter = tile.continuesAfter
      } else {
        const span: RawSpan = {
          tile,
          startColumn: col,
          endColumn: col,
          startDayKey: column.key,
          continuesBefore: tile.continuesBefore,
          continuesAfter: tile.continuesAfter,
        }
        rawSpans.push(span)
        activeById.set(id, span)
      }
    }
    for (const id of activeById.keys()) {
      if (!seenInCol.has(id)) activeById.delete(id)
    }
  }

  // Pack longer multi-day spans first so continuous bars sit cleanly along the top.
  rawSpans.sort(
    (left, right) =>
      right.endColumn -
        right.startColumn -
        (left.endColumn - left.startColumn) ||
      left.startColumn - right.startColumn ||
      left.tile.key.localeCompare(right.tile.key),
  )

  // Columns that overflow reserve their bottom row for the `+N` pill. A column
  // can overflow with only ALL_DAY_MAX_ROWS events (a bar blocked elsewhere on
  // its span), so packing repeats until every overflowing column is reserved:
  // the set only grows, so this ends within `columnCount` passes.
  const reserved = columns.map(
    (column) => column.allDayTiles.length > ALL_DAY_MAX_ROWS,
  )
  for (;;) {
    const packed = packAllDaySpans(rawSpans, columns, reserved)
    let grew = false
    for (let col = 0; col < columnCount; col += 1) {
      if (!reserved[col] && packed.overflow[col]! > 0) {
        reserved[col] = true
        grew = true
      }
    }
    if (grew) continue

    const overflows: AllDayOverflowBadge[] = []
    for (let col = 0; col < columnCount; col += 1) {
      const overflow = packed.overflow[col]!
      if (overflow > 0) {
        overflows.push({
          columnIndex: col,
          column: columns[col]!,
          overflow,
          row: ALL_DAY_MAX_ROWS - 1,
        })
      }
    }
    return { spans: packed.spans, overflows }
  }
}

function packAllDaySpans(
  rawSpans: readonly Omit<AllDaySpan, "key" | "row">[],
  columns: readonly PageColumnV1[],
  reserved: readonly boolean[],
): { spans: AllDaySpan[]; overflow: number[] } {
  const columnCount = columns.length
  const occupied = Array.from({ length: ALL_DAY_MAX_ROWS }, () =>
    Array<boolean>(columnCount).fill(false),
  )
  const placedInColumn = Array<number>(columnCount).fill(0)
  const spans: AllDaySpan[] = []

  for (const span of rawSpans) {
    let placedRow = -1
    for (let row = 0; row < ALL_DAY_MAX_ROWS; row += 1) {
      let fits = true
      for (let col = span.startColumn; col <= span.endColumn; col += 1) {
        const maxRow = reserved[col]
          ? ALL_DAY_MAX_ROWS - 2
          : ALL_DAY_MAX_ROWS - 1
        if (row > maxRow || occupied[row]![col]) {
          fits = false
          break
        }
      }
      if (fits) {
        placedRow = row
        break
      }
    }
    if (placedRow >= 0) {
      for (let col = span.startColumn; col <= span.endColumn; col += 1) {
        occupied[placedRow]![col] = true
        placedInColumn[col]! += 1
      }
      spans.push({
        key: `${span.startDayKey}:${span.tile.identity.source}:${span.tile.identity.uid}`,
        tile: span.tile,
        startColumn: span.startColumn,
        endColumn: span.endColumn,
        startDayKey: span.startDayKey,
        row: placedRow,
        continuesBefore: span.continuesBefore,
        continuesAfter: span.continuesAfter,
      })
    }
  }
  return {
    spans,
    overflow: columns.map(
      (column, col) => column.allDayTiles.length - placedInColumn[col]!,
    ),
  }
}

/**
 * The lane's row count for the active pages. At rest we size to the committed
 * page so timed-only weeks collapse to zero height; while panning/springing we
 * size across all mounted pages so incoming/outgoing pills never clip mid-swipe.
 */
export function allDayLaneRows(
  pages: readonly HeaderPage[],
  moving = false,
): number {
  const active = moving ? pages : pages.filter((page) => page.committed)
  const source = active.length > 0 ? active : pages
  let rows = 0
  for (const page of source)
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
  moving = false,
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
  moving?: boolean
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
  const laneRows = allDayLaneRows(pages, moving)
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
          backgroundColor: theme.calendarChrome,
          borderColor: theme.calendarGridLine,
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
        style={[
          styles.dateHeaderGutter,
          { borderColor: theme.calendarGridLine },
        ]}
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
  pagingLog.render("slot")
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
                    color: isToday ? theme.actionText : theme.calendarWeekday,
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
                      color: isToday ? theme.background : theme.calendarDate,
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
        <AllDayLane
          pageKey={presentation.pageKey}
          columns={presentation.columns}
          committed={committed}
          laneHeight={laneHeight}
          rowHeight={rowHeight}
          onAllDayPress={onAllDayPress}
          onAllDayOverflow={onAllDayOverflow}
        />
      )}
    </View>
  )
}

function AllDayLane({
  pageKey,
  columns,
  committed,
  laneHeight,
  rowHeight,
  onAllDayPress,
  onAllDayOverflow,
}: {
  pageKey: string
  columns: readonly PageColumnV1[]
  committed: boolean
  laneHeight: number
  rowHeight: number
  onAllDayPress: (uid: string) => void
  onAllDayOverflow: (tiles: readonly PageAllDayTileV1[]) => void
}) {
  const { t } = useTranslation()
  const theme = useTheme()
  const { spans, overflows } = layoutAllDayLane(columns)
  const columnCount = Math.max(columns.length, 1)
  const ios = Platform.OS === "ios"
  const laneRows = Math.round(
    (laneHeight - 2 * ALL_DAY_LANE_PADDING + ALL_DAY_ROW_GAP) /
      (rowHeight + ALL_DAY_ROW_GAP),
  )
  // Packed longest-first, announced in reading order: Monday's bars and pills
  // before Tuesday's, top row before bottom row.
  const items = [
    ...spans.map((span) => ({ kind: "span" as const, span })),
    ...overflows.map((badge) => ({ kind: "more" as const, badge })),
  ].sort(
    (left, right) =>
      itemColumn(left) - itemColumn(right) || itemRow(left) - itemRow(right),
  )
  // The pills are ~18pt tall: the lane's outer edges (above row 0, below the
  // last row) lend them vertical touch area; rows never borrow from each other.
  const slot = (startColumn: number, endColumn: number, row: number) => {
    const slopTop = row === 0 ? ALL_DAY_VERTICAL_SLOP : 0
    const slopBottom = row === laneRows - 1 ? ALL_DAY_VERTICAL_SLOP : 0
    return {
      hitSlop: { top: slopTop, bottom: slopBottom },
      style: [
        styles.allDaySpanSlot,
        {
          left: `${(startColumn / columnCount) * 100}%` as const,
          width:
            `${((endColumn - startColumn + 1) / columnCount) * 100}%` as const,
          top:
            ALL_DAY_LANE_PADDING +
            row * (rowHeight + ALL_DAY_ROW_GAP) -
            slopTop,
          height: rowHeight + slopTop + slopBottom,
          paddingTop: slopTop,
          paddingBottom: slopBottom,
        },
      ],
    }
  }
  return (
    <View
      testID={`owned-calendar-all-day-lane-${pageKey}`}
      style={[styles.allDayLane, { height: laneHeight }]}
    >
      {items.map((item) => {
        if (item.kind === "span") {
          const { span } = item
          const { hitSlop, style } = slot(
            span.startColumn,
            span.endColumn,
            span.row,
          )
          return (
            <View key={span.key} style={style}>
              <Pressable
                testID={`owned-calendar-all-day-${span.startDayKey}-${span.tile.identity.uid}`}
                // Only the settled page is interactive and announced; the others
                // only paint, as the timed tiles do.
                disabled={!committed}
                accessible={committed}
                accessibilityRole={committed ? "button" : undefined}
                accessibilityLabel={
                  committed ? span.tile.accessibilityLabel : undefined
                }
                accessibilityHint={
                  committed ? t("calendar.event.hint") : undefined
                }
                hitSlop={hitSlop}
                onPress={() => onAllDayPress(span.tile.identity.uid)}
                android_ripple={
                  ios ? undefined : { color: theme.ripple, foreground: true }
                }
                style={({ pressed }) => [
                  styles.allDayPill,
                  {
                    height: rowHeight,
                    backgroundColor: span.tile.appearance.surface,
                    borderColor: span.tile.appearance.outline,
                    borderWidth: span.tile.appearance.increasedContrast ? 1 : 0,
                  },
                  // Square edges only where the event crosses a week boundary.
                  span.continuesBefore && styles.allDayContinuesBefore,
                  span.continuesAfter && styles.allDayContinuesAfter,
                  ios && pressed && { opacity: StateOpacity.pressed },
                ]}
              >
                {!span.tile.appearance.increasedContrast && (
                  <View
                    testID={`owned-calendar-all-day-${span.startDayKey}-${span.tile.identity.uid}-border`}
                    pointerEvents="none"
                    style={[
                      styles.allDayBorder,
                      { borderColor: span.tile.appearance.border },
                      span.continuesBefore &&
                        styles.allDayBorderContinuesBefore,
                      span.continuesAfter && styles.allDayBorderContinuesAfter,
                    ]}
                  />
                )}
                {!span.continuesBefore && (
                  <View
                    style={[
                      styles.allDayStripe,
                      { backgroundColor: span.tile.appearance.accent },
                    ]}
                  />
                )}
                <ThemedText
                  accessible={false}
                  numberOfLines={1}
                  ellipsizeMode="tail"
                  maxFontSizeMultiplier={ALL_DAY_MAX_FONT_SCALE}
                  style={[
                    styles.allDayText,
                    { color: span.tile.appearance.foreground },
                  ]}
                >
                  {span.tile.title}
                </ThemedText>
              </Pressable>
            </View>
          )
        }
        const { columnIndex, column, overflow, row } = item.badge
        const { hitSlop, style } = slot(columnIndex, columnIndex, row)
        const moreLabel = t("calendar.allDay.moreLabel", { count: overflow })
        return (
          <View key={`more:${column.key}`} style={style}>
            <Pressable
              testID={`owned-calendar-all-day-more-${column.key}`}
              disabled={!committed}
              accessible={committed}
              accessibilityRole={committed ? "button" : undefined}
              accessibilityLabel={
                committed
                  ? columns.length > 1
                    ? `${column.header.label}, ${moreLabel}`
                    : moreLabel
                  : undefined
              }
              accessibilityHint={
                committed ? t("calendar.event.chooser.hint") : undefined
              }
              hitSlop={hitSlop}
              onPress={() => onAllDayOverflow(column.allDayTiles)}
              android_ripple={
                ios ? undefined : { color: theme.ripple, foreground: true }
              }
              style={({ pressed }) => [
                styles.allDayPill,
                styles.allDayMore,
                {
                  height: rowHeight,
                  backgroundColor: theme.backgroundSelected,
                },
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
          </View>
        )
      })}
    </View>
  )
}

type AllDayLaneItem =
  | { kind: "span"; span: AllDaySpan }
  | { kind: "more"; badge: AllDayOverflowBadge }

function itemColumn(item: AllDayLaneItem): number {
  return item.kind === "span" ? item.span.startColumn : item.badge.columnIndex
}

function itemRow(item: AllDayLaneItem): number {
  return item.kind === "span" ? item.span.row : item.badge.row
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
  // Not clipped: the outer rows' touch slop reaches past the lane's padding.
  // The header viewport still clips every page horizontally.
  allDayLane: { position: "relative" },
  allDaySpanSlot: {
    position: "absolute",
    paddingHorizontal: 1,
  },
  allDayPill: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    overflow: "hidden",
    borderRadius: 4,
    borderCurve: "continuous",
    paddingHorizontal: 4,
    paddingStart: 4 + ALL_DAY_STRIPE_WIDTH,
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
  allDayBorder: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderRadius: 4,
    borderCurve: "continuous",
    borderWidth: 1,
    borderStartWidth: 0,
  },
  allDayBorderContinuesBefore: {
    borderTopLeftRadius: 0,
    borderBottomLeftRadius: 0,
  },
  allDayBorderContinuesAfter: {
    borderEndWidth: 0,
    borderTopRightRadius: 0,
    borderBottomRightRadius: 0,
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
