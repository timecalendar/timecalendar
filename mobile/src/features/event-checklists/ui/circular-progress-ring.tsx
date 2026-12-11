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
  const safeTotal = total > 0 ? total : 0
  const isComplete = safeTotal > 0 && completed >= safeTotal
  const ratio =
    safeTotal > 0 ? Math.max(0, Math.min(1, completed / safeTotal)) : 0
  const angle = ratio * 360

  const circleGeometry = {
    width: size,
    height: size,
    borderRadius: half,
    borderWidth: strokeWidth,
  }

  return (
    <View
      testID={testID}
      style={[styles.container, { width: size, height: size }]}
    >
      {isComplete ? (
        <>
          <View
            testID={testID === undefined ? undefined : `${testID}-complete`}
            style={[styles.circle, circleGeometry, { borderColor: color }]}
          />
          <Icon
            {...(testID === undefined ? {} : { testID: `${testID}-check` })}
            ios="checkmark"
            android="check"
            iosWeight="bold"
            size={Math.round(size * CHECKMARK_RATIO)}
            color={color}
            scaling="fixed"
          />
        </>
      ) : (
        <>
          <View
            testID={testID === undefined ? undefined : `${testID}-track`}
            style={[
              styles.circle,
              circleGeometry,
              { borderColor: color, opacity: TRACK_OPACITY },
            ]}
          />
          {angle > 0 && (
            <View
              testID={testID === undefined ? undefined : `${testID}-right-clip`}
              style={[
                styles.halfClip,
                { left: half, width: half, height: size },
              ]}
            >
              <View
                testID={
                  testID === undefined ? undefined : `${testID}-right-arc`
                }
                style={[
                  styles.arc,
                  circleGeometry,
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
              testID={testID === undefined ? undefined : `${testID}-left-clip`}
              style={[styles.halfClip, { left: 0, width: half, height: size }]}
            >
              <View
                testID={testID === undefined ? undefined : `${testID}-left-arc`}
                style={[
                  styles.arc,
                  circleGeometry,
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
