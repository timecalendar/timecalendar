import { router } from "expo-router"
import type { SFSymbol } from "expo-symbols"
import { useTranslation } from "react-i18next"
import { Platform, Pressable, StyleSheet, View } from "react-native"

import {
  Icon,
  joinRowName,
  ListCell,
  type ListRowPosition,
  type MaterialGlyph,
  ThemedText,
} from "@/design"
import { dayKey } from "@/features/calendar/data/day-key"
import {
  type AppLocale,
  formatTimeRange,
} from "@/features/calendar/data/format"
import { eventRoute } from "@/features/calendar/data/routes"
import {
  ChevronMaxFontScale,
  IconSize,
  ListGeometry,
  Spacing,
  StateOpacity,
  type ThemeColor,
  useIsAccessibilityTextSize,
  useTheme,
} from "@/theme"

import {
  formatActivityDay,
  formatActivityMetaDate,
  formatActivityRange,
} from "./activity-format"
import type { ActivityItem } from "./activity-items"
import {
  type ActivityChangeSubtype,
  type ChangedDifference,
  classifyChangedItem,
  describeChangedItem,
  isSameDayTimeChange,
  parseRange,
} from "./describe-change"

type SemanticHue = "positive" | "destructive" | "warning" | "informational"

interface VisualTreatment {
  hue: SemanticHue
  soft: ThemeColor
  ios: SFSymbol
  android: MaterialGlyph
  kindKey: string
}

const SOFT_BY_HUE: Record<SemanticHue, ThemeColor> = {
  positive: "positiveSoft",
  destructive: "destructiveSoft",
  warning: "warningSoft",
  informational: "informationalSoft",
}

function treatmentForItem(
  item: ActivityItem,
  subtype: ActivityChangeSubtype | null,
): VisualTreatment {
  if (item.kind === "new") {
    return {
      hue: "positive",
      soft: SOFT_BY_HUE.positive,
      ios: "plus",
      android: "add",
      kindKey: "activity.kind.new",
    }
  }
  if (item.kind === "cancelled") {
    return {
      hue: "destructive",
      soft: SOFT_BY_HUE.destructive,
      ios: "xmark",
      android: "close",
      kindKey: "activity.kind.cancelled",
    }
  }
  switch (subtype) {
    case "time":
      return {
        hue: "warning",
        soft: SOFT_BY_HUE.warning,
        ios: "clock",
        android: "alarm",
        kindKey: "activity.kind.time",
      }
    case "location":
    case "locationAdded":
    case "locationRemoved":
      return {
        hue: "informational",
        soft: SOFT_BY_HUE.informational,
        ios: "mappin",
        android: "location_on",
        kindKey: `activity.kind.${subtype}`,
      }
    case "title":
      return {
        hue: "informational",
        soft: SOFT_BY_HUE.informational,
        ios: "pencil",
        android: "edit",
        kindKey: "activity.kind.title",
      }
    case "timeAndLocation":
    case "titleAndTime":
    case "titleAndLocation":
    case "multiple":
      return {
        hue: "informational",
        soft: SOFT_BY_HUE.informational,
        ios: "arrow.left.arrow.right",
        android: "edit",
        kindKey: `activity.kind.${subtype}`,
      }
    default:
      return {
        hue: "informational",
        soft: SOFT_BY_HUE.informational,
        ios: "arrow.left.arrow.right",
        android: "edit",
        kindKey: "activity.kind.changed",
      }
  }
}

export interface ActivityRowProps {
  item: ActivityItem
  position: ListRowPosition
  locale: AppLocale
  displayZone: string
  uses24HourClock: boolean | null
  now: Date
  onOpenEvent?: ((uid: string, eventDayKey?: string) => void) | undefined
}

/**
 * Renders one Activity timeline change inside an inset-grouped `ListCell` with
 * a semantic leading icon tile, explicit change-subtype eyebrow, clear before →
 * after delta, and compact icon-prefixed date/room metadata.
 */
export function ActivityRow({
  item,
  position,
  locale,
  displayZone,
  uses24HourClock,
  now,
  onOpenEvent,
}: ActivityRowProps) {
  const { t } = useTranslation()
  const theme = useTheme()
  const accessibilitySize = useIsAccessibilityTextSize()

  const event = item.kind === "changed" ? item.change.newItem : item.event
  const range = parseRange(event)

  const sameDayTimeShift =
    item.kind === "changed" &&
    isSameDayTimeChange(
      item.change.previousItem,
      item.change.newItem,
      displayZone,
    )

  const formatDiffTime = (start: Date, end: Date) =>
    sameDayTimeShift
      ? formatTimeRange(start, end, locale, displayZone, uses24HourClock)
      : formatActivityRange(
          start,
          end,
          locale,
          displayZone,
          uses24HourClock,
          now,
        )

  const differences =
    item.kind === "changed"
      ? describeChangedItem(
          item.change.previousItem,
          item.change.newItem,
          formatDiffTime,
        )
      : []

  const subtype =
    item.kind === "changed" ? classifyChangedItem(differences) : null
  const treatment = treatmentForItem(item, subtype)

  const timeChanged = differences.some((d) => d.field === "time")
  const locationChanged = differences.some((d) => d.field === "location")
  const trimmedLocation = event.location?.trim()
  const unchangedLocation =
    !locationChanged && trimmedLocation ? trimmedLocation : undefined

  const metaDate =
    range === null
      ? null
      : formatActivityMetaDate(
          range[0],
          range[1],
          locale,
          displayZone,
          uses24HourClock,
          now,
        )

  const showFullDateMeta = !timeChanged && metaDate !== null
  const showSameDayDateOnly = timeChanged && sameDayTimeShift && range !== null
  const calendarMetaDay = showFullDateMeta
    ? metaDate.day
    : showSameDayDateOnly && range !== null
      ? formatActivityDay(range[0], locale, displayZone, now)
      : null
  const calendarMetaTime = showFullDateMeta ? metaDate.time : null

  const spokenTime =
    range === null
      ? undefined
      : formatActivityRange(
          range[0],
          range[1],
          locale,
          displayZone,
          uses24HourClock,
          now,
        )

  const spokenDiffs = differences.map((diff) => {
    const field = t(`activity.change.field.${diff.field}`)
    if (diff.from.length === 0) {
      return t("activity.change.spokenAdded", { field, to: diff.to })
    }
    if (diff.to.length === 0) {
      return t("activity.change.spokenRemoved", { field, from: diff.from })
    }
    return t("activity.change.spoken", {
      field,
      from: diff.from,
      to: diff.to,
    })
  })

  const actionLabel = t(treatment.kindKey)
  const accessibilityLabel = joinRowName([
    t(`activity.item.${item.kind}.accessibilityLabel`, {
      title: event.title,
    }),
    actionLabel,
    spokenTime,
    unchangedLocation,
    ...spokenDiffs,
  ])

  const hasMetaRow = calendarMetaDay !== null || unchangedLocation !== undefined
  const isCancelled = item.kind === "cancelled"
  const arrow = t("activity.change.arrow")

  const rowContent = (
    <View style={styles.rowInner}>
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={[styles.tile, { backgroundColor: theme[treatment.soft] }]}
      >
        <Icon
          ios={treatment.ios}
          android={treatment.android}
          size={IconSize.medium}
          color={theme[treatment.hue]}
          scaling="fixed"
        />
      </View>
      <View style={styles.body}>
        <ThemedText type="caption" themeColor={treatment.hue} numberOfLines={2}>
          {actionLabel}
        </ThemedText>
        <ThemedText
          type={isCancelled ? "callout" : "label"}
          tone={isCancelled ? "secondary" : "primary"}
          style={isCancelled ? styles.struck : undefined}
          numberOfLines={4}
        >
          {event.title}
        </ThemedText>
        {differences.length > 0 ? (
          <View style={styles.diffStack}>
            {differences.map((diff) => (
              <DiffRow
                key={diff.field}
                diff={diff}
                hue={treatment.hue}
                arrow={arrow}
                formerly={t("activity.change.formerly", { title: diff.from })}
              />
            ))}
          </View>
        ) : null}
        {hasMetaRow ? (
          <View
            style={[styles.metaRow, accessibilitySize && styles.metaRowStacked]}
          >
            {calendarMetaDay !== null ? (
              <View style={styles.metaChunk}>
                <Icon
                  ios="calendar"
                  android="calendar_today"
                  size={IconSize.small}
                  color={theme.textSecondary}
                  scaling="text"
                  maxFontSizeMultiplier={ChevronMaxFontScale}
                />
                <ThemedText type="caption" tone="secondary" numberOfLines={2}>
                  {calendarMetaDay}
                </ThemedText>
                {calendarMetaTime !== null ? (
                  <>
                    <View
                      style={[
                        styles.metaHairline,
                        { backgroundColor: theme.separator },
                      ]}
                    />
                    <ThemedText
                      type="caption"
                      tone="secondary"
                      numberOfLines={2}
                    >
                      {calendarMetaTime}
                    </ThemedText>
                  </>
                ) : null}
              </View>
            ) : null}
            {unchangedLocation !== undefined ? (
              <View style={styles.metaChunk}>
                <Icon
                  ios="mappin"
                  android="location_on"
                  size={IconSize.small}
                  color={theme.textSecondary}
                  scaling="text"
                  maxFontSizeMultiplier={ChevronMaxFontScale}
                />
                <ThemedText type="caption" tone="secondary" numberOfLines={2}>
                  {unchangedLocation}
                </ThemedText>
              </View>
            ) : null}
          </View>
        ) : null}
      </View>
      {!isCancelled ? (
        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={styles.chevronCol}
        >
          <Icon
            ios="chevron.right"
            android="chevron_right"
            size={IconSize.small}
            color={theme.outline}
            scaling="text"
            maxFontSizeMultiplier={ChevronMaxFontScale}
          />
        </View>
      ) : null}
    </View>
  )

  const handlePress = () => {
    if (onOpenEvent !== undefined) {
      const eventDayKey =
        range === null ? undefined : dayKey(range[0], displayZone)
      onOpenEvent(event.uid, eventDayKey)
      return
    }
    router.push(eventRoute(event.uid))
  }

  return (
    <ListCell
      padded={false}
      position={position}
      leadingWidth={ListGeometry.ios.leadingIconTile}
      testID={`activity-cell-${item.kind}-${event.uid}`}
    >
      {isCancelled ? (
        <View
          testID={`activity-cancelled-${event.uid}`}
          accessible
          accessibilityLabel={accessibilityLabel}
          style={styles.rowContainer}
        >
          {rowContent}
        </View>
      ) : (
        <Pressable
          testID={`activity-${item.kind}-${event.uid}`}
          accessibilityRole="button"
          accessibilityLabel={accessibilityLabel}
          accessibilityHint={t("activity.item.hint")}
          onPress={handlePress}
          android_ripple={{ color: theme.ripple }}
          style={({ pressed }) => [
            styles.rowContainer,
            pressed && Platform.OS === "ios" && styles.pressed,
          ]}
        >
          {rowContent}
        </Pressable>
      )}
    </ListCell>
  )
}

function DiffRow({
  diff,
  hue,
  arrow,
  formerly,
}: {
  diff: ChangedDifference
  hue: SemanticHue
  arrow: string
  formerly: string
}) {
  if (diff.field === "title") {
    return (
      <ThemedText type="footnote" tone="secondary" numberOfLines={3}>
        {formerly}
      </ThemedText>
    )
  }
  if (diff.field === "location" && diff.from.length === 0) {
    return (
      <ThemedText type="label" tone="primary" numberOfLines={2}>
        {diff.to}
      </ThemedText>
    )
  }
  if (diff.field === "location" && diff.to.length === 0) {
    return (
      <ThemedText
        type="footnote"
        tone="secondary"
        style={styles.struck}
        numberOfLines={2}
      >
        {diff.from}
      </ThemedText>
    )
  }
  return (
    <View style={styles.diffRow}>
      <ThemedText
        type="footnote"
        tone="secondary"
        style={styles.struck}
        numberOfLines={3}
      >
        {diff.from}
      </ThemedText>
      <ThemedText type="footnote" themeColor={hue}>
        {arrow}
      </ThemedText>
      <ThemedText type="label" tone="primary" numberOfLines={3}>
        {diff.to}
      </ThemedText>
    </View>
  )
}

const styles = StyleSheet.create({
  rowContainer: {
    width: "100%",
  },
  pressed: {
    opacity: StateOpacity.pressed,
  },
  rowInner: {
    flexDirection: "row",
    alignItems: "center",
    gap: ListGeometry.leadingGap,
    paddingVertical: Platform.select({
      ios: ListGeometry.ios.rowPaddingVertical,
      default: ListGeometry.android.rowPaddingVertical,
    }),
    paddingHorizontal: ListGeometry.rowPaddingHorizontal,
  },
  tile: {
    width: ListGeometry.ios.leadingIconTile,
    height: ListGeometry.ios.leadingIconTile,
    borderRadius: ListGeometry.ios.leadingIconTileRadius,
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "flex-start",
    marginTop: 1,
  },
  body: {
    flex: 1,
    minWidth: 0,
    gap: Spacing.half,
  },
  struck: {
    textDecorationLine: "line-through",
  },
  diffStack: {
    marginTop: Spacing.half,
    gap: Spacing.half,
  },
  diffRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "baseline",
    columnGap: Spacing.one,
    rowGap: Spacing.half,
  },
  metaRow: {
    marginTop: Spacing.half,
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    columnGap: Spacing.twoHalf,
    rowGap: Spacing.one,
  },
  metaRowStacked: {
    flexDirection: "column",
    alignItems: "flex-start",
  },
  metaChunk: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: Spacing.one,
  },
  metaHairline: {
    width: 1,
    height: Spacing.twoHalf,
    marginHorizontal: Spacing.half,
  },
  chevronCol: {
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "center",
  },
})
