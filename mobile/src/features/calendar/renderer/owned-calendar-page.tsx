import type { TFunction } from "i18next"
import { type ComponentRef, useEffect, useState } from "react"
import {
  type LayoutChangeEvent,
  PixelRatio,
  Platform,
  Pressable,
  type PressableStateCallbackType,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native"
import Animated, {
  type SharedValue,
  useAnimatedStyle,
} from "react-native-reanimated"

import { EventSurfaceContext, Icon, ThemedText } from "@/design"
import {
  type EventDate,
  eventKey,
  MIN_TILE_WIDTH,
  minutePositionTop,
  type PagePresentationV1,
  type PageTileV1,
  planTargetConflicts,
  roundToDevicePixel,
} from "@/features/calendar/data"
import { ChecklistProgressIndicator } from "@/features/event-checklists"
import { Spacing, StateOpacity, TypeRamp, useTheme } from "@/theme"

import CalendarFocusObserverView from "./calendar-focus-observer"
import {
  horizontalRectangleStyle,
  TILE_TRAILING_GAP,
} from "./owned-calendar-geometry"
import { pagingLog } from "./owned-calendar-paging-log"
import type { OwnedCalendarProbeDiagnostic } from "./owned-calendar-shell"
import {
  cappedLineHeight,
  drawnPlace,
  roughLineCount,
  titleBesideSymbol,
} from "./tile-text"

/** Diameter of the indicator's leading cap — its non-color shape cue. */
const NOW_CAP_SIZE = 8
const POINT_MARKER_SIZE = 4
const TILE_STRIPE_WIDTH = 3
const TILE_PADDING_HORIZONTAL = Spacing.one
const TILE_PADDING_VERTICAL = Spacing.half
/** Tile text grows with Dynamic Type, capped so a 30-minute class keeps a line. */
const TILE_MAX_FONT_SCALE = 1.25
const TILE_LINE_HEIGHT = Number(TypeRamp.captionSmall.style.lineHeight)
const TILE_FONT_SIZE = Number(TypeRamp.captionSmall.style.fontSize)
/** The text lines a tile needs before its place gets two lines, then three. */
const TWO_LINE_PLACE_ROOM = 5
const THREE_LINE_PLACE_ROOM = 7
/**
 * The width, at the normal text size, under which the place keeps one line: a column too
 * narrow for a word like "Bâtiment" would only cut it in two.
 */
const WRAPPED_PLACE_MIN_WIDTH = 48
const REPEAT_SIZE = 13
const REPEAT_INSET = 2
/** What the symbol takes from the first line of the title, with a gap before it. */
const REPEAT_ROOM = REPEAT_SIZE + REPEAT_INSET
/** A tile without room for a short word beside the symbol leaves it out. */
const REPEAT_MIN_WIDTH = 48
/** The least gap between the title and the symbol. */
const REPEAT_GAP = 2
const PIXEL_RATIO = PixelRatio.get()
const PAGE_PLATFORM = Platform.OS === "ios" ? "ios" : "android"
const MINIMUM_TARGET = PAGE_PLATFORM === "ios" ? 44 : 48
// A scalar, so worklets capture a number rather than the `StyleSheet` module.
const HAIRLINE_WIDTH = StyleSheet.hairlineWidth
/** Width of the increased-contrast tile outline; a 4pt point keeps 1pt. */
const INCREASED_CONTRAST_BORDER = 2

export type PageEventHandlers = {
  onEventPress: (date: EventDate) => void
  onEventFocused: (key: string, dateKey: string, pageKey: string) => void
  onChooseConflict: (tiles: readonly PageTileV1[]) => void
  registerTarget: (
    key: string,
    dateKey: string,
    minute: number,
    node: ComponentRef<typeof View> | null,
  ) => void
  isEventActivationBlocked: () => boolean
  onProbeDiagnostic?:
    | ((diagnostic: OwnedCalendarProbeDiagnostic) => void)
    | undefined
}

function liveEventVisualGeometry(
  shape: "point" | "interval",
  startMinute: number,
  endMinute: number,
  pixelsPerHour: number,
) {
  "worklet"
  const top = minutePositionTop(startMinute, pixelsPerHour, PIXEL_RATIO)
  if (shape === "point") {
    // A marker at 00:00 or 24:00 stays whole inside the day.
    return {
      top: Math.max(
        0,
        Math.min(
          roundToDevicePixel(top - POINT_MARKER_SIZE / 2, PIXEL_RATIO),
          24 * pixelsPerHour - POINT_MARKER_SIZE,
        ),
      ),
      height: POINT_MARKER_SIZE,
    }
  }
  // Both edges snap to the device grid, so back-to-back tiles meet with no
  // gap or overlap and align with the hour lines.
  const bottom = minutePositionTop(endMinute, pixelsPerHour, PIXEL_RATIO)
  return { top, height: Math.max(bottom - top, HAIRLINE_WIDTH) }
}

function liveEventInteractionGeometry(
  visual: { top: number; height: number },
  dayHeight: number,
  minimum: number,
) {
  "worklet"
  const height = Math.min(dayHeight, Math.max(visual.height, minimum))
  const center = visual.top + visual.height / 2
  return {
    top: Math.max(0, Math.min(center - height / 2, dayHeight - height)),
    height,
  }
}

/**
 * One timeline page. Its presentation is frozen per page key and its props are
 * stable while it stays in the window (its handlers included), so a page
 * crossing renders only the page that enters the window and the pages whose
 * `committed` flips. React Compiler keeps what a page drew; no `memo` is needed.
 */
export function CalendarPage({
  presentation,
  left,
  width,
  height,
  committed,
  nowDateKey,
  nowMinuteOfDay,
  nowLabel,
  pixelsPerHour,
  settledPixelsPerHour,
  handlers,
  t,
}: {
  presentation: PagePresentationV1
  left: number
  width: number
  height: number
  committed: boolean
  nowDateKey: string | null
  nowMinuteOfDay: number
  nowLabel: string | undefined
  pixelsPerHour: SharedValue<number>
  settledPixelsPerHour: number
  handlers: PageEventHandlers
  t: TFunction
}) {
  const theme = useTheme()
  const { fontScale } = useWindowDimensions()
  const { pageKey } = presentation
  const columnWidth = width / Math.max(presentation.columns.length, 1)
  useEffect(() => {
    pagingLog.mount(pageKey)
  }, [pageKey])
  return (
    <View
      testID={`owned-calendar-page-${pageKey}`}
      collapsable={false}
      accessible={false}
      accessibilityElementsHidden={!committed}
      accessibilityState={{ busy: presentation.status === "loading" }}
      importantForAccessibility={committed ? "yes" : "no-hide-descendants"}
      style={[styles.page, { left, width, height }]}
    >
      <View style={styles.dayColumns} pointerEvents="none">
        {presentation.columns.map((column) => (
          <View
            key={column.key}
            testID={`owned-calendar-column-${column.key}`}
            accessible={false}
            importantForAccessibility="no-hide-descendants"
            style={[
              styles.dayColumn,
              {
                borderColor: theme.calendarGridLine,
                backgroundColor:
                  column.key === nowDateKey
                    ? theme.calendarTodayColumn
                    : undefined,
              },
            ]}
          />
        ))}
      </View>
      <View pointerEvents="box-none" style={styles.tileColumns}>
        {presentation.columns.map((column) => (
          <TileColumn
            key={column.key}
            pageKey={pageKey}
            dateKey={column.key}
            tiles={column.tiles}
            committed={committed}
            columnWidth={columnWidth}
            fontScale={fontScale}
            pixelsPerHour={pixelsPerHour}
            settledPixelsPerHour={settledPixelsPerHour}
            handlers={handlers}
            t={t}
          />
        ))}
      </View>
      <View style={styles.dayColumns} pointerEvents="box-none">
        {presentation.columns.map((column) => {
          const isToday = column.key === nowDateKey
          const exposesNow = isToday && committed
          return (
            <View
              key={column.key}
              pointerEvents="box-none"
              accessible={false}
              importantForAccessibility={
                exposesNow ? "no" : "no-hide-descendants"
              }
              style={styles.nowColumn}
            >
              {isToday && (
                <NowIndicator
                  testID={`owned-calendar-now-${column.key}`}
                  minuteOfDay={nowMinuteOfDay}
                  pixelsPerHour={pixelsPerHour}
                  settledPixelsPerHour={settledPixelsPerHour}
                  color={theme.primary}
                  accessibilityLabel={exposesNow ? nowLabel : undefined}
                />
              )}
            </View>
          )
        })}
      </View>
    </View>
  )
}

function TileColumn({
  pageKey,
  dateKey,
  tiles,
  committed,
  columnWidth,
  fontScale,
  pixelsPerHour,
  settledPixelsPerHour,
  handlers,
  t,
}: {
  pageKey: string
  dateKey: string
  tiles: readonly PageTileV1[]
  committed: boolean
  columnWidth: number
  fontScale: number
  pixelsPerHour: SharedValue<number>
  settledPixelsPerHour: number
  handlers: PageEventHandlers
  t: TFunction
}) {
  // Settling on a page only adds its invisible targets: the painted tiles and
  // their text stay mounted, so a page crossing never re-lays out visible text.
  const conflicts = committed
    ? planTargetConflicts({
        items: tiles,
        pixelsPerHour: settledPixelsPerHour,
        platform: PAGE_PLATFORM,
      })
    : []
  // iOS tints the pressed overlap; Android draws its foreground ripple.
  const theme = useTheme()
  const conflictRipple =
    PAGE_PLATFORM === "ios"
      ? undefined
      : { color: theme.ripple, foreground: true }
  return (
    <View
      pointerEvents={committed ? "box-none" : "none"}
      style={styles.tileColumn}
    >
      {tiles.map((tile) => (
        <CalendarTile
          key={tile.key}
          pageKey={pageKey}
          tile={tile}
          dateKey={dateKey}
          committed={committed}
          columnWidth={columnWidth}
          fontScale={fontScale}
          pixelsPerHour={pixelsPerHour}
          settledPixelsPerHour={settledPixelsPerHour}
          handlers={handlers}
          t={t}
        />
      ))}
      {conflicts.map((component) =>
        component.items.length > 1 ? (
          <Pressable
            key={`conflict:${component.key}`}
            testID={`owned-calendar-conflict-${component.key}`}
            accessible={false}
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            onPress={() => {
              if (!handlers.isEventActivationBlocked())
                handlers.onChooseConflict(component.items)
            }}
            android_ripple={conflictRipple}
            style={({ pressed }: PressableStateCallbackType) => [
              styles.conflictTarget,
              horizontalRectangleStyle(component.rectangle),
              {
                top: component.rectangle.top,
                height: component.rectangle.bottom - component.rectangle.top,
              },
              PAGE_PLATFORM === "ios" &&
                pressed && {
                  backgroundColor: theme.backgroundSelected,
                  opacity: 1 - StateOpacity.pressed,
                },
            ]}
          />
        ) : null,
      )}
    </View>
  )
}

function probeTargetFrame(
  onProbeDiagnostic: PageEventHandlers["onProbeDiagnostic"],
  identity: string,
  order: number,
) {
  if (onProbeDiagnostic === undefined) return undefined
  return ({ nativeEvent }: LayoutChangeEvent) =>
    onProbeDiagnostic({
      kind: "target-frame",
      identity,
      order,
      frame: nativeEvent.layout,
    })
}

// The accent is a child stripe, not `borderLeftWidth`: a leading border on
// rounded corners mitres into a bump where it meets the top edge. A segment
// that continues past midnight squares off the edge it continues through.
// Under increased contrast, an overnight segment drops the outline edge it
// continues through, and a 4pt point marker keeps 1pt so its fill still shows.
function tileSurfaceStyle(tile: PageTileV1) {
  return [
    {
      backgroundColor: tile.appearance.surface,
      borderColor: tile.appearance.outline,
      borderWidth: tileBorderWidth(tile),
    },
    tile.continuesBefore && styles.tileContinuesBefore,
    tile.continuesAfter && styles.tileContinuesAfter,
  ]
}

function tileBorderWidth(tile: PageTileV1) {
  if (!tile.appearance.increasedContrast) return 0
  return tile.shape === "point" ? 1 : INCREASED_CONTRAST_BORDER
}

/** The tile's width in points, as `horizontalRectangleStyle` lays it out. */
function tileWidth(tile: PageTileV1, columnWidth: number) {
  return (
    (tile.endX - tile.startX) * columnWidth -
    (tile.endX === 1 ? TILE_TRAILING_GAP : 0)
  )
}

/** The width that a line of text has in a tile of `width` points. */
function tileTextWidth(tile: PageTileV1, width: number) {
  return (
    width -
    2 * TILE_PADDING_HORIZONTAL -
    TILE_STRIPE_WIDTH -
    2 * tileBorderWidth(tile)
  )
}

/**
 * The title of a tile that has the symbol of a repetition. Undefined when it has none: the
 * title keeps the room of a tile that is too small for both.
 */
function titleBesideRepeat(
  tile: PageTileV1,
  box: { width: number; height: number; lines: number; place: string },
  fontSize: number,
) {
  if (!tile.repeats || box.width < REPEAT_MIN_WIDTH) return undefined
  if (box.height < REPEAT_SIZE + 2 * REPEAT_INSET) return undefined
  const symbolStart =
    tileTextWidth(tile, box.width) + TILE_PADDING_HORIZONTAL - REPEAT_ROOM
  // A place takes the second of two lines.
  const onOneLine = box.lines === 1 || (box.lines === 2 && box.place !== "")
  return titleBesideSymbol(
    tile.title,
    symbolStart - REPEAT_GAP,
    fontSize,
    onOneLine,
  )
}

/**
 * The lines of the place in a tile of `lines` text lines; the title has the others. Both
 * limits together are the height of the tile, so the system ends a text that is cut with
 * "…", even when the rough counts are wrong. The place has the lines it needs, and those
 * that a short title leaves.
 */
function placeLineCount(
  title: string,
  place: string,
  textWidth: number,
  lines: number,
  textScale: number,
) {
  if (lines < TWO_LINE_PLACE_ROOM) return 1
  if (textWidth < WRAPPED_PLACE_MIN_WIDTH * textScale) return 1
  const fontSize = TILE_FONT_SIZE * textScale
  return Math.min(
    lines >= THREE_LINE_PLACE_ROOM ? 3 : 2,
    Math.max(
      1,
      roughLineCount(place, textWidth, fontSize),
      lines - roughLineCount(title, textWidth, fontSize),
    ),
  )
}

/**
 * The title of a tile, then its place when there is one. `besideRepeat` is the title with its
 * first line before the symbol of a repetition, when the tile has that symbol.
 */
function TileTexts({
  tile,
  width,
  lines,
  place,
  besideRepeat,
  fontScale,
}: {
  tile: PageTileV1
  width: number
  lines: number
  place: string
  besideRepeat: string | undefined
  fontScale: number
}) {
  const lineHeight = cappedLineHeight(
    TILE_LINE_HEIGHT,
    fontScale,
    TILE_MAX_FONT_SCALE,
  )
  const textScale = Math.min(fontScale, TILE_MAX_FONT_SCALE)
  const textWidth = tileTextWidth(tile, width)
  const title = besideRepeat ?? tile.title
  const placeLines =
    place === "" ? 0 : placeLineCount(title, place, textWidth, lines, textScale)
  const titleLines = lines - placeLines
  return (
    <>
      <ThemedText
        accessible={false}
        type="captionSmall"
        numberOfLines={titleLines}
        ellipsizeMode="tail"
        maxFontSizeMultiplier={TILE_MAX_FONT_SCALE}
        style={[
          styles.tileText,
          styles.tileTitle,
          tile.canceled && styles.tileTitleCanceled,
          besideRepeat !== undefined &&
            titleLines === 1 &&
            styles.tileTitleBesideRepeat,
          { color: tile.appearance.foreground, lineHeight },
        ]}
      >
        {title}
      </ThemedText>
      {placeLines > 0 && (
        <ThemedText
          accessible={false}
          type="captionSmall"
          numberOfLines={placeLines}
          ellipsizeMode="tail"
          android_hyphenationFrequency="none"
          textBreakStrategy="simple"
          maxFontSizeMultiplier={TILE_MAX_FONT_SCALE}
          style={[
            styles.tileText,
            { color: tile.appearance.secondaryForeground, lineHeight },
          ]}
        >
          {placeLines > 1 ? place : tile.location}
        </ThemedText>
      )}
    </>
  )
}

/** How many text lines fit in the settled tile at the capped Dynamic Type size. */
function tileLineCount(
  tile: PageTileV1,
  settledHeight: number,
  textLineHeight: number,
) {
  const outline = 2 * tileBorderWidth(tile)
  return Math.max(
    1,
    Math.floor(
      (settledHeight - 2 * TILE_PADDING_VERTICAL - outline) / textLineHeight,
    ),
  )
}

function TileContent({
  tile,
  settledPixelsPerHour,
  columnWidth,
  fontScale,
}: {
  tile: PageTileV1
  settledPixelsPerHour: number
  columnWidth: number
  fontScale: number
}) {
  if (tile.shape !== "interval") return null
  // A sliver narrower than a glyph shows its colour only.
  const width = tileWidth(tile, columnWidth)
  if (width < MIN_TILE_WIDTH) return null
  const textScale = Math.min(fontScale, TILE_MAX_FONT_SCALE)
  const textLineHeight = TILE_LINE_HEIGHT * textScale
  const settledHeight =
    ((tile.endMinute - tile.startMinute) / 60) * settledPixelsPerHour
  const allLines = tileLineCount(tile, settledHeight, textLineHeight)
  // Narrow overlapping tiles (~25pt in portrait Week) wrap into single-letter
  // columns if given the full vertical line budget; cap to 2 crisp title lines.
  const narrow = width < 36
  // Reserve the bottom line when the corner progress ring renders so text
  // never collides with the ring tucked into the bottom-right corner.
  const showsChecklist =
    tile.checklist !== undefined &&
    tile.checklist.total > 0 &&
    settledHeight >= 40 &&
    width >= 28
  // The ring is 12–14pt tall plus its corner inset: dropping one text line is
  // 1–3pt short on medium tiles, so the text budget ends above the ring.
  const ringReserve = (width < 48 ? 12 : 14) + Spacing.one + 2
  const lines = showsChecklist
    ? Math.min(
        allLines,
        Math.max(
          1,
          Math.floor(
            (settledHeight -
              TILE_PADDING_VERTICAL -
              2 * tileBorderWidth(tile) -
              ringReserve) /
              textLineHeight,
          ),
        ),
      )
    : allLines
  const place =
    !narrow && lines >= 2 && tile.location ? drawnPlace(tile.location) : ""
  const besideRepeat = titleBesideRepeat(
    tile,
    { width, height: settledHeight, lines, place },
    TILE_FONT_SIZE * textScale,
  )
  return (
    <>
      <TileTexts
        tile={tile}
        width={width}
        lines={narrow ? Math.min(lines, 2) : lines}
        place={place}
        besideRepeat={besideRepeat}
        fontScale={fontScale}
      />
      {besideRepeat !== undefined && (
        <View pointerEvents="none" style={styles.tileRepeat}>
          <Icon
            ios="repeat"
            android="repeat"
            size={REPEAT_SIZE}
            color={tile.appearance.secondaryForeground}
            scaling="fixed"
            testID={`calendar-tile-repeat-${tile.key}`}
          />
        </View>
      )}
      {showsChecklist && (
        <View pointerEvents="none" style={styles.tileChecklistBadge}>
          <EventSurfaceContext value={tile.appearance}>
            <ChecklistProgressIndicator
              progress={tile.checklist}
              variant="compact"
              bounds={{ width, height: settledHeight }}
            />
          </EventSurfaceContext>
        </View>
      )}
    </>
  )
}

/**
 * One event on every mounted page. The painted surface is laid out at its true
 * height — never a scaled layer — so text stays on the pixel grid while the
 * canvas scrolls. Only the settled page adds the native target and focus
 * observer; toggling `committed` leaves the painted tile and its text mounted.
 */
function CalendarTile({
  pageKey,
  tile,
  dateKey,
  committed,
  columnWidth,
  fontScale,
  pixelsPerHour,
  settledPixelsPerHour,
  handlers,
  t,
}: {
  pageKey: string
  tile: PageTileV1
  dateKey: string
  committed: boolean
  columnWidth: number
  fontScale: number
  pixelsPerHour: SharedValue<number>
  settledPixelsPerHour: number
  handlers: PageEventHandlers
  t: TFunction
}) {
  const [pressed, setPressed] = useState(false)
  // A page that leaves the settled slot mid-press never gets `onPressOut`.
  if (!committed && pressed) setPressed(false)
  const settledVisual = liveEventVisualGeometry(
    tile.shape,
    tile.startMinute,
    tile.endMinute,
    settledPixelsPerHour,
  )
  const interaction = liveEventInteractionGeometry(
    settledVisual,
    24 * settledPixelsPerHour,
    MINIMUM_TARGET,
  )
  return (
    <>
      <CalendarTileVisual
        tile={tile}
        live={committed}
        pressed={committed && pressed}
        columnWidth={columnWidth}
        fontScale={fontScale}
        pixelsPerHour={pixelsPerHour}
        settledPixelsPerHour={settledPixelsPerHour}
      />
      {committed && (
        <View
          testID={`owned-calendar-event-${eventKey(tile.identity)}`}
          pointerEvents="box-none"
          onLayout={probeTargetFrame(
            handlers.onProbeDiagnostic,
            tile.key,
            tile.accessibilityOrder,
          )}
          style={[
            styles.tileAnchor,
            horizontalRectangleStyle({ left: tile.startX, right: tile.endX }),
            interaction,
          ]}
        >
          <CalendarFocusObserverView
            testID={`owned-calendar-focus-observer-${eventKey(tile.identity)}`}
            identity={tile.key}
            dateKey={dateKey}
            pageKey={pageKey}
            onAccessibilityFocused={({ nativeEvent }) =>
              handlers.onEventFocused(
                nativeEvent.identity,
                nativeEvent.dateKey,
                nativeEvent.pageKey,
              )
            }
            style={styles.tileTarget}
          >
            <Pressable
              ref={(node) =>
                handlers.registerTarget(
                  tile.key,
                  dateKey,
                  tile.startMinute,
                  node,
                )
              }
              accessible
              importantForAccessibility="yes"
              accessibilityRole="button"
              accessibilityLabel={tile.accessibilityLabel}
              accessibilityHint={t("calendar.event.hint")}
              onPress={() => handlers.onEventPress(tile.identity)}
              onPressIn={() => setPressed(true)}
              onPressOut={() => setPressed(false)}
              style={styles.tileTarget}
            />
          </CalendarFocusObserverView>
        </View>
      )}
    </>
  )
}

// Visible geometry comes from the UI thread alone — never from a React prop —
// so a settled zoom reaching native before or after the shared scale paints
// the same frame. The settled page follows the pinch with real `top`/`height`
// layout; the others hold the settled scale and do not re-lay out mid-pinch.
function CalendarTileVisual({
  tile,
  live,
  pressed,
  columnWidth,
  fontScale,
  pixelsPerHour,
  settledPixelsPerHour,
}: {
  tile: PageTileV1
  live: boolean
  pressed: boolean
  columnWidth: number
  fontScale: number
  pixelsPerHour: SharedValue<number>
  settledPixelsPerHour: number
}) {
  const theme = useTheme()
  // Destructure scalars before the worklet so Reanimated never tries to copy
  // the full PageTileV1 object (which holds JS Date fields startsAt/endsAt).
  const { shape, startMinute, endMinute } = tile
  // Off-screen pages capture no shared value, so a pinch never wakes them.
  const liveScale = live ? pixelsPerHour : null
  const geometryStyle = useAnimatedStyle(() => {
    const visual = liveEventVisualGeometry(
      shape,
      startMinute,
      endMinute,
      liveScale !== null ? liveScale.get() : settledPixelsPerHour,
    )
    return { top: visual.top, height: visual.height }
  })
  return (
    <Animated.View
      testID={`owned-calendar-visual-${eventKey(tile.identity)}`}
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      style={[
        styles.tile,
        tileSurfaceStyle(tile),
        horizontalRectangleStyle({ left: tile.startX, right: tile.endX }),
        tile.canceled && { backgroundColor: theme.calendarCanvas },
        pressed && styles.tilePressed,
        geometryStyle,
      ]}
    >
      {tile.shape === "interval" && !tile.appearance.increasedContrast && (
        <View
          testID={`owned-calendar-visual-${eventKey(tile.identity)}-border`}
          pointerEvents="none"
          style={[
            styles.tileBorder,
            { borderColor: tile.appearance.border },
            tile.continuesBefore && styles.tileBorderContinuesBefore,
            tile.continuesAfter && styles.tileBorderContinuesAfter,
          ]}
        />
      )}
      <View
        testID={`owned-calendar-visual-${eventKey(tile.identity)}-stripe`}
        style={[styles.tileStripe, { backgroundColor: tile.appearance.accent }]}
      />
      <TileContent
        tile={tile}
        settledPixelsPerHour={settledPixelsPerHour}
        columnWidth={columnWidth}
        fontScale={fontScale}
      />
    </Animated.View>
  )
}

function nowIndicatorTop(minuteOfDay: number, pixelsPerHour: number) {
  "worklet"
  return Math.max(
    0,
    Math.min(
      minutePositionTop(
        minuteOfDay,
        pixelsPerHour,
        PIXEL_RATIO,
        -NOW_CAP_SIZE / 2,
      ),
      24 * pixelsPerHour - NOW_CAP_SIZE,
    ),
  )
}

// The current-time indicator. Its non-color cue is SHAPE: a filled cap at the
// leading edge of the rule, legible in greyscale and without colour perception.
// The visible cue uses UI-thread transforms; its semantic sibling uses settled
// native layout so accessibility bounds do not depend on synchronous transforms.
function NowIndicator({
  testID,
  minuteOfDay,
  pixelsPerHour,
  settledPixelsPerHour,
  color,
  accessibilityLabel,
}: {
  testID: string
  minuteOfDay: number
  pixelsPerHour: SharedValue<number>
  settledPixelsPerHour: number
  color: string
  accessibilityLabel: string | undefined
}) {
  // The cap stays whole at 00:00 and 24:00 instead of spilling past the day.
  const positionStyle = useAnimatedStyle(() => {
    const scale = pixelsPerHour.get()
    return {
      transform: [{ translateY: nowIndicatorTop(minuteOfDay, scale) }],
    }
  })
  return (
    <>
      <View
        testID={testID}
        pointerEvents="none"
        accessible={accessibilityLabel !== undefined}
        accessibilityRole={
          accessibilityLabel === undefined ? undefined : "text"
        }
        accessibilityLabel={accessibilityLabel}
        importantForAccessibility={
          accessibilityLabel === undefined ? "no-hide-descendants" : "yes"
        }
        style={[
          styles.nowIndicator,
          {
            top: nowIndicatorTop(minuteOfDay, settledPixelsPerHour),
            height: NOW_CAP_SIZE,
          },
        ]}
      />
      <Animated.View
        testID={`${testID}-visual`}
        pointerEvents="none"
        accessible={false}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={[styles.nowIndicator, positionStyle]}
      >
        <View style={[styles.nowIndicatorCap, { backgroundColor: color }]} />
        <View style={[styles.nowIndicatorRule, { backgroundColor: color }]} />
      </Animated.View>
    </>
  )
}

const styles = StyleSheet.create({
  page: { position: "absolute", top: 0 },
  dayColumns: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    flexDirection: "row",
  },
  dayColumn: { flex: 1, borderRightWidth: HAIRLINE_WIDTH },
  nowColumn: { flex: 1 },
  nowIndicator: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    flexDirection: "row",
    alignItems: "center",
  },
  nowIndicatorCap: {
    width: NOW_CAP_SIZE,
    height: NOW_CAP_SIZE,
    borderRadius: NOW_CAP_SIZE / 2,
  },
  nowIndicatorRule: { flex: 1, height: 2 },
  tileColumns: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    flexDirection: "row",
  },
  tileColumn: { flex: 1, position: "relative" },
  tileAnchor: { position: "absolute" },
  tileTarget: { flex: 1 },
  conflictTarget: { position: "absolute" },
  tile: {
    position: "absolute",
    overflow: "hidden",
    borderRadius: 5,
    borderCurve: "continuous",
    paddingHorizontal: TILE_PADDING_HORIZONTAL,
    paddingStart: TILE_PADDING_HORIZONTAL + TILE_STRIPE_WIDTH,
    paddingVertical: TILE_PADDING_VERTICAL,
  },
  tileBorder: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderRadius: 5,
    borderCurve: "continuous",
    borderWidth: 1,
    borderStartWidth: 0,
  },
  tileBorderContinuesBefore: {
    borderTopWidth: 0,
    borderTopLeftRadius: 0,
    borderTopRightRadius: 0,
  },
  tileBorderContinuesAfter: {
    borderBottomWidth: 0,
    borderBottomLeftRadius: 0,
    borderBottomRightRadius: 0,
  },
  tileTitleBesideRepeat: { paddingEnd: REPEAT_ROOM - TILE_PADDING_HORIZONTAL },
  tileRepeat: {
    position: "absolute",
    end: REPEAT_INSET,
    top: REPEAT_INSET,
  },
  tileChecklistBadge: {
    position: "absolute",
    right: Spacing.one,
    bottom: Spacing.one,
  },
  tileStripe: {
    position: "absolute",
    start: 0,
    top: 0,
    bottom: 0,
    width: TILE_STRIPE_WIDTH,
  },
  tileContinuesBefore: {
    borderTopLeftRadius: 0,
    borderTopRightRadius: 0,
    borderTopWidth: 0,
  },
  tileContinuesAfter: {
    borderBottomLeftRadius: 0,
    borderBottomRightRadius: 0,
    borderBottomWidth: 0,
  },
  tilePressed: { opacity: StateOpacity.pressed },
  tileText: { includeFontPadding: false },
  tileTitle: { fontWeight: 600 },
  tileTitleCanceled: { textDecorationLine: "line-through" },
})
