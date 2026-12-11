import type { TFunction } from "i18next"
import { StyleSheet, View } from "react-native"

import { ThemedText, useEventSurfaceAppearance } from "@/design"
import type { ChecklistProgress } from "@/features/event-checklists/data"
import { Radii, Spacing, useTheme } from "@/theme"

import { CircularProgressRing } from "./circular-progress-ring"

export type ChecklistProgressVariant = "inline" | "compact"

const INLINE_RING_SIZE = 14
const INLINE_RING_STROKE = 2
const COMPACT_RING_SIZE = 14
const COMPACT_RING_STROKE = 2
const COMPACT_DENSE_RING_SIZE = 12
const COMPACT_DENSE_RING_STROKE = 1.5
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
        <CircularProgressRing
          completed={progress.completed}
          total={progress.total}
          color={color}
          size={INLINE_RING_SIZE}
          strokeWidth={INLINE_RING_STROKE}
          testID="checklist-progress-inline-ring"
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

  const dense = isDense(bounds)

  return (
    <View
      testID="checklist-progress-compact"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={styles.compact}
    >
      <CircularProgressRing
        completed={progress.completed}
        total={progress.total}
        color={color}
        size={dense ? COMPACT_DENSE_RING_SIZE : COMPACT_RING_SIZE}
        strokeWidth={dense ? COMPACT_DENSE_RING_STROKE : COMPACT_RING_STROKE}
        testID="checklist-progress-ring"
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
