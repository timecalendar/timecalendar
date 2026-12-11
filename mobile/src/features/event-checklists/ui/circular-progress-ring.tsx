import { StyleSheet, View } from "react-native"

import { Icon } from "@/design"

const DEFAULT_SIZE = 14
const DEFAULT_STROKE_WIDTH = 2
const TRACK_OPACITY = 0.28
const CHECKMARK_RATIO = 0.6

export type CircularProgressRingProps = {
  completed: number
  total: number
  color: string
  /** Even integer diameter so `size / 2` avoids a half-pixel seam. */
  size?: number
  strokeWidth?: number
  testID?: string | undefined
}

function childTestID(
  base: string | undefined,
  suffix: string,
): string | undefined {
  return base === undefined ? undefined : `${base}-${suffix}`
}

function progressAngle(completed: number, total: number): number {
  if (total <= 0) return 0
  return Math.max(0, Math.min(1, completed / total)) * 360
}

type RingGeometry = {
  size: number
  half: number
  circle: {
    width: number
    height: number
    borderRadius: number
    borderWidth: number
  }
}

function CompleteRing({
  geometry,
  color,
  testID,
}: {
  geometry: RingGeometry
  color: string
  testID: string | undefined
}) {
  const checkId = childTestID(testID, "check")
  return (
    <>
      <View
        testID={childTestID(testID, "complete")}
        style={[styles.circle, geometry.circle, { borderColor: color }]}
      />
      <Icon
        {...(checkId === undefined ? {} : { testID: checkId })}
        ios="checkmark"
        android="check"
        iosWeight="bold"
        size={Math.round(geometry.size * CHECKMARK_RATIO)}
        color={color}
        scaling="fixed"
      />
    </>
  )
}

function PartialRing({
  geometry,
  angle,
  color,
  testID,
}: {
  geometry: RingGeometry
  angle: number
  color: string
  testID: string | undefined
}) {
  const { size, half, circle } = geometry
  return (
    <>
      <View
        testID={childTestID(testID, "track")}
        style={[
          styles.circle,
          circle,
          { borderColor: color, opacity: TRACK_OPACITY },
        ]}
      />
      {angle > 0 && (
        <View
          testID={childTestID(testID, "right-clip")}
          style={[styles.halfClip, { left: half, width: half, height: size }]}
        >
          <View
            testID={childTestID(testID, "right-arc")}
            style={[
              styles.arc,
              circle,
              styles.rightArcMask,
              {
                left: -half,
                borderBottomColor: color,
                borderLeftColor: color,
                transform: [{ rotate: `${45 + Math.min(angle, 180)}deg` }],
              },
            ]}
          />
        </View>
      )}
      {angle > 180 && (
        <View
          testID={childTestID(testID, "left-clip")}
          style={[styles.halfClip, { left: 0, width: half, height: size }]}
        >
          <View
            testID={childTestID(testID, "left-arc")}
            style={[
              styles.arc,
              circle,
              styles.leftArcMask,
              {
                left: 0,
                borderTopColor: color,
                borderRightColor: color,
                transform: [{ rotate: `${45 + (angle - 180)}deg` }],
              },
            ]}
          />
        </View>
      )}
    </>
  )
}

/**
 * Pure React Native determinate circular progress ring ("Camembert ring") drawn
 * with rotated half-clipped borders — zero SVG or native SwiftUI overhead so
 * dozens of calendar tiles can mount inside a pinch-zoomable grid.
 */
export function CircularProgressRing({
  completed,
  total,
  color,
  size = DEFAULT_SIZE,
  strokeWidth = DEFAULT_STROKE_WIDTH,
  testID,
}: CircularProgressRingProps) {
  const half = size / 2
  const geometry: RingGeometry = {
    size,
    half,
    circle: {
      width: size,
      height: size,
      borderRadius: half,
      borderWidth: strokeWidth,
    },
  }
  const isComplete = total > 0 && completed >= total
  const angle = progressAngle(completed, total)

  return (
    <View
      testID={testID}
      style={[styles.container, { width: size, height: size }]}
    >
      {isComplete ? (
        <CompleteRing geometry={geometry} color={color} testID={testID} />
      ) : (
        <PartialRing
          geometry={geometry}
          angle={angle}
          color={color}
          testID={testID}
        />
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    position: "relative",
    alignItems: "center",
    justifyContent: "center",
  },
  circle: {
    position: "absolute",
    top: 0,
    left: 0,
  },
  halfClip: {
    position: "absolute",
    top: 0,
    overflow: "hidden",
  },
  arc: {
    position: "absolute",
    top: 0,
  },
  rightArcMask: {
    borderTopColor: "transparent",
    borderRightColor: "transparent",
  },
  leftArcMask: {
    borderBottomColor: "transparent",
    borderLeftColor: "transparent",
  },
})
