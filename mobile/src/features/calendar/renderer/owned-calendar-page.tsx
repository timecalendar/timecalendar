import type { TFunction } from "i18next"
import { type ComponentRef, useEffect, useState } from "react"
import {
  type LayoutChangeEvent,
  PixelRatio,
  Platform,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native"
import Animated, {
  type SharedValue,
  useAnimatedStyle,
} from "react-native-reanimated"

import { EventSurfaceContext, ThemedText } from "@/design"
import {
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
  useMinutePositionStyle,
} from "./owned-calendar-geometry"
import { pagingLog } from "./owned-calendar-paging-log"
import type { OwnedCalendarProbeDiagnostic } from "./owned-calendar-shell"

/** Diameter of the indicator's leading cap — its non-color shape cue. */
const NOW_CAP_SIZE = 8
const POINT_MARKER_SIZE = 4
const TILE_STRIPE_WIDTH = 3
const TILE_PADDING_HORIZONTAL = Spacing.one
const TILE_PADDING_VERTICAL = Spacing.half
/** Tile text grows with Dynamic Type, capped so a 30-minute class keeps a line. */
const TILE_MAX_FONT_SCALE = 1.25
const TILE_LINE_HEIGHT = Number(TypeRamp.captionSmall.style.lineHeight)
const PIXEL_RATIO = PixelRatio.get()
const PAGE_PLATFORM = Platform.OS === "ios" ? "ios" : "android"
const MINIMUM_TARGET = PAGE_PLATFORM === "ios" ? 44 : 48

export type PageEventHandlers = {
  onEventPress: (uid: string) => void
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
  return shape === "point"
    ? {
        top: roundToDevicePixel(top - POINT_MARKER_SIZE / 2, PIXEL_RATIO),
        height: POINT_MARKER_SIZE,
      }
    : {
        top,
        height: ((endMinute - startMinute) / 60) * pixelsPerHour,
      }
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
 * stable while it stays in the window, so a page crossing renders only the page
 * that enters the window.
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
  const textLineHeight =
    TILE_LINE_HEIGHT * Math.min(fontScale, TILE_MAX_FONT_SCALE)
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
            style={[styles.dayColumn, { borderColor: theme.separator }]}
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
            textLineHeight={textLineHeight}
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
  textLineHeight,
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
  textLineHeight: number
  pixelsPerHour: SharedValue<number>
  settledPixelsPerHour: number
  handlers: PageEventHandlers
  t: TFunction
}) {
  pagingLog.render("column")
  // Settling on a page only adds its invisible targets: the painted tiles and
  // their text stay mounted, so a page crossing never re-lays out visible text.
  const conflicts = committed
    ? planTargetConflicts({
        items: tiles,
        pixelsPerHour: settledPixelsPerHour,
        platform: PAGE_PLATFORM,
      })
    : []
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
          textLineHeight={textLineHeight}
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
            style={[
              styles.conflictTarget,
              horizontalRectangleStyle(component.rectangle),
              {
                top: component.rectangle.top,
                height: component.rectangle.bottom - component.rectangle.top,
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
function tileSurfaceStyle(tile: PageTileV1) {
  return [
    {
      backgroundColor: tile.appearance.surface,
      borderColor: tile.appearance.outline,
      borderWidth: tile.appearance.increasedContrast ? 2 : 0,
    },
    tile.continuesBefore && styles.tileContinuesBefore,
    tile.continuesAfter && styles.tileContinuesAfter,
  ]
}

/** The tile's width in points, as `horizontalRectangleStyle` lays it out. */
function tileWidth(tile: PageTileV1, columnWidth: number) {
  return (
    (tile.endX - tile.startX) * columnWidth -
    (tile.endX === 1 ? TILE_TRAILING_GAP : 0)
  )
}

/** How many text lines fit in the settled tile at the capped Dynamic Type size. */
function tileLineCount(settledHeight: number, textLineHeight: number) {
  return Math.max(
    1,
    Math.floor((settledHeight - 2 * TILE_PADDING_VERTICAL) / textLineHeight),
  )
}

function TileContent({
  tile,
  settledPixelsPerHour,
  columnWidth,
  textLineHeight,
}: {
  tile: PageTileV1
  settledPixelsPerHour: number
  columnWidth: number
  textLineHeight: number
}) {
  if (tile.shape !== "interval") return null
  // A sliver narrower than a glyph shows its colour only.
  const width = tileWidth(tile, columnWidth)
  if (width < MIN_TILE_WIDTH) return null
  const settledHeight =
    ((tile.endMinute - tile.startMinute) / 60) * settledPixelsPerHour
  const lines = tileLineCount(settledHeight, textLineHeight)
  // Narrow overlapping tiles (~25pt in portrait Week) wrap into single-letter
  // columns if given the full vertical line budget; cap to 2 crisp title lines.
  const narrow = width < 36
  const showsLocation = !narrow && tile.location !== undefined && lines >= 2
  const titleLines = narrow
    ? Math.min(lines, 2)
    : showsLocation
      ? lines - 1
      : lines
  const textStyle = { color: tile.appearance.foreground }
  return (
    <>
      <ThemedText
        accessible={false}
        type="captionSmall"
        numberOfLines={titleLines}
        ellipsizeMode="tail"
        maxFontSizeMultiplier={TILE_MAX_FONT_SCALE}
        style={[styles.tileText, styles.tileTitle, textStyle]}
      >
        {tile.title}
      </ThemedText>
      {showsLocation && (
        <ThemedText
          accessible={false}
          type="captionSmall"
          numberOfLines={1}
          ellipsizeMode="tail"
          maxFontSizeMultiplier={TILE_MAX_FONT_SCALE}
          style={[styles.tileText, textStyle]}
        >
          {tile.location}
        </ThemedText>
      )}
      {settledHeight >= 60 && (
        <EventSurfaceContext value={tile.appearance}>
          <ChecklistProgressIndicator
            progress={tile.checklist}
            variant="compact"
          />
        </EventSurfaceContext>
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
  textLineHeight,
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
  textLineHeight: number
  pixelsPerHour: SharedValue<number>
  settledPixelsPerHour: number
  handlers: PageEventHandlers
  t: TFunction
}) {
  const [pressed, setPressed] = useState(false)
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
        textLineHeight={textLineHeight}
        pixelsPerHour={pixelsPerHour}
        settledPixelsPerHour={settledPixelsPerHour}
      />
      {committed && (
        <View
          testID={`owned-calendar-event-${tile.identity.uid}`}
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
            testID={`owned-calendar-focus-observer-${tile.identity.uid}`}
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
              onPress={() => handlers.onEventPress(tile.identity.uid)}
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
  textLineHeight,
  pixelsPerHour,
  settledPixelsPerHour,
}: {
  tile: PageTileV1
  live: boolean
  pressed: boolean
  columnWidth: number
  textLineHeight: number
  pixelsPerHour: SharedValue<number>
  settledPixelsPerHour: number
}) {
  // Destructure scalars before the worklet so Reanimated never tries to copy
  // the full PageTileV1 object (which holds JS Date fields startsAt/endsAt).
  const { shape, startMinute, endMinute } = tile
  const geometryStyle = useAnimatedStyle(() => {
    const visual = liveEventVisualGeometry(
      shape,
      startMinute,
      endMinute,
      live ? pixelsPerHour.get() : settledPixelsPerHour,
    )
    return {
      top: visual.top,
      height: Math.max(visual.height, StyleSheet.hairlineWidth),
    }
  })
  return (
    <Animated.View
      testID={`owned-calendar-visual-${tile.identity.uid}`}
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      style={[
        styles.tile,
        tileSurfaceStyle(tile),
        horizontalRectangleStyle({ left: tile.startX, right: tile.endX }),
        pressed && styles.tilePressed,
        geometryStyle,
      ]}
    >
      <View
        testID={`owned-calendar-visual-${tile.identity.uid}-stripe`}
        style={[styles.tileStripe, { backgroundColor: tile.appearance.accent }]}
      />
      <TileContent
        tile={tile}
        settledPixelsPerHour={settledPixelsPerHour}
        columnWidth={columnWidth}
        textLineHeight={textLineHeight}
      />
    </Animated.View>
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
  const positionStyle = useMinutePositionStyle(
    minuteOfDay,
    pixelsPerHour,
    -NOW_CAP_SIZE / 2,
  )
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
            top: minutePositionTop(
              minuteOfDay,
              settledPixelsPerHour,
              PIXEL_RATIO,
              -NOW_CAP_SIZE / 2,
            ),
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
  dayColumn: { flex: 1, borderRightWidth: StyleSheet.hairlineWidth },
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
    borderRadius: 2,
    paddingHorizontal: TILE_PADDING_HORIZONTAL,
    paddingStart: TILE_PADDING_HORIZONTAL + TILE_STRIPE_WIDTH,
    paddingVertical: TILE_PADDING_VERTICAL,
  },
  tileStripe: {
    position: "absolute",
    start: 0,
    top: 0,
    bottom: 0,
    width: TILE_STRIPE_WIDTH,
  },
  tileContinuesBefore: { borderTopLeftRadius: 0, borderTopRightRadius: 0 },
  tileContinuesAfter: {
    borderBottomLeftRadius: 0,
    borderBottomRightRadius: 0,
  },
  tilePressed: { opacity: StateOpacity.pressed },
  tileText: { includeFontPadding: false },
  tileTitle: { fontWeight: 600 },
})
