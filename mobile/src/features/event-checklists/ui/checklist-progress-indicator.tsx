import type { TFunction } from "i18next"
import { Platform, StyleSheet, View } from "react-native"

import { Icon, ThemedText, useEventSurfaceAppearance } from "@/design"
import type { ChecklistProgress } from "@/features/event-checklists/data"
import { Radii, Spacing, useTheme } from "@/theme"

import { CircularProgressRing } from "./circular-progress-ring"

export type ChecklistProgressVariant = "inline" | "compact"

const MARK_SIZE = 14
const MARK_STROKE = 2
const DENSE_MARK_SIZE = 12
const DENSE_MARK_STROKE = 1.5
const INLINE_MAX_FONT_SCALE = 1.25

export function checklistProgressLabel(
  t: TFunction,
  progress: ChecklistProgress | undefined,
): string | undefined {
  if (progress === undefined || progress.total === 0) return undefined
  return t("eventChecklist.progress.completed", {
    completed: progress.completed,
    total: progress.total,
  })
}

function isDense(
  bounds: { width: number; height: number } | undefined,
): boolean {
  return bounds !== undefined && (bounds.width < 48 || bounds.height < 24)
}

/**
 * The mark of the tasks of a class, drawn like an image: it keeps its size with large
 * text. iPhone has a symbol for a list of tasks, Android a ring that fills up.
 */
function TasksMark({
  progress,
  color,
  dense = false,
  testID,
}: {
  progress: ChecklistProgress
  color: string
  dense?: boolean
  testID: string
}) {
  const size = dense ? DENSE_MARK_SIZE : MARK_SIZE
  if (Platform.OS === "ios")
    return (
      <Icon
        ios={progress.isComplete ? "checklist.checked" : "checklist"}
        size={size}
        color={color}
        scaling="fixed"
        testID={testID}
      />
    )
  return (
    <CircularProgressRing
      completed={progress.completed}
      total={progress.total}
      color={color}
      size={size}
      strokeWidth={dense ? DENSE_MARK_STROKE : MARK_STROKE}
      testID={testID}
    />
  )
}

/** How many tasks of a class are done: `inline` with the count, `compact` in a tile. */
export function ChecklistProgressIndicator({
  progress,
  variant = "inline",
  bounds,
}: {
  progress: ChecklistProgress | undefined
  variant?: ChecklistProgressVariant
  bounds?: { width: number; height: number }
}) {
  const theme = useTheme()
  const surface = useEventSurfaceAppearance()
  if (progress === undefined || progress.total === 0) return null

  const color =
    surface?.foreground ??
    (progress.isComplete ? theme.positive : theme.informational)

  if (variant === "inline") {
    const count = `${progress.completed}/${progress.total}`
    return (
      <View
        testID="checklist-progress-inline"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={[styles.inline, { borderColor: color }]}
      >
        <TasksMark
          progress={progress}
          color={color}
          testID="checklist-progress-inline-mark"
        />
        <ThemedText
          testID="checklist-progress-inline-label"
          type="caption"
          numberOfLines={1}
          maxFontSizeMultiplier={INLINE_MAX_FONT_SCALE}
          style={[styles.inlineCount, { color }]}
        >
          {count}
        </ThemedText>
      </View>
    )
  }

  return (
    <View
      testID="checklist-progress-compact"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={styles.compact}
    >
      <TasksMark
        progress={progress}
        // The symbol is as quiet as the place; the thin ring needs the full color.
        color={
          Platform.OS === "ios"
            ? (surface?.secondaryForeground ?? color)
            : color
        }
        dense={isDense(bounds)}
        testID="checklist-progress-compact-mark"
      />
    </View>
  )
}

const styles = StyleSheet.create({
  inline: {
    alignItems: "center",
    alignSelf: "flex-start",
    borderRadius: Radii.pill,
    borderWidth: 1,
    flexDirection: "row",
    flexShrink: 1,
    gap: Spacing.one,
    maxWidth: "100%",
    overflow: "hidden",
    paddingHorizontal: Spacing.two,
    paddingVertical: Spacing.half,
  },
  inlineCount: {
    flexShrink: 1,
    fontVariant: ["tabular-nums"],
  },
  compact: {
    alignSelf: "flex-start",
  },
})
