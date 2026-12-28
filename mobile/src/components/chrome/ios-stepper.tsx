import { useEffect, useEffectEvent, useState } from "react"
import {
  type AccessibilityActionEvent,
  Pressable,
  StyleSheet,
  View,
} from "react-native"

import { useResolvedScheme } from "@/components/chrome/compose-host"
import { isGlass } from "@/design/list/grouped-shape"
import { StepperStyle, useTheme } from "@/theme"

export type IosStepperProps = {
  /** The name of the number, read before it: "Number of times". */
  label: string
  /** The number as it is read, "10 times". The row shows it beside the buttons. */
  valueLabel: string
  value: number
  onChange: (value: number) => void
  min: number
  max: number
  testID: string
}

type Direction = -1 | 1

const HOLD_DELAY = 500
const REPEAT_DELAY = 100
const FAST_REPEAT_DELAY = 40
const STEPS_BEFORE_FAST = 10

/**
 * iPhone: two buttons that change a small number one by one, or fast while they are held.
 * They draw no text. Android has `AndroidNumberField`.
 *
 * They look like the stepper of the system. SwiftUI draws its own `Stepper` out of its row
 * while a page of React Native scrolls, and its buttons cannot say here that the finger
 * left, so a held one would not know when to stop.
 */
export function IosStepper({
  label,
  valueLabel,
  value,
  onChange,
  min,
  max,
  testID,
}: IosStepperProps) {
  const scheme = useResolvedScheme()
  const [held, setHeld] = useState<{ by: Direction; from: number } | null>(null)
  const canStep = (by: Direction) => (by < 0 ? value > min : value < max)
  const step = (by: Direction) => {
    if (canStep(by)) onChange(value + by)
  }
  const isRepeating = held !== null && canStep(held.by)
  const isFast =
    held !== null && Math.abs(value - held.from) > STEPS_BEFORE_FAST
  const repeat = useEffectEvent(() => {
    if (held !== null) step(held.by)
  })

  // Each step waits until the one before is drawn: a slow page never owes steps to a finger
  // that already left. At a limit, or when the row goes away, nothing is left to fire.
  useEffect(() => {
    if (!isRepeating) return
    const timer = setTimeout(
      () => repeat(),
      isFast ? FAST_REPEAT_DELAY : REPEAT_DELAY,
    )
    return () => clearTimeout(timer)
  }, [isRepeating, isFast, value])

  const onAccessibilityAction = ({ nativeEvent }: AccessibilityActionEvent) => {
    if (nativeEvent.actionName === "increment") step(1)
    if (nativeEvent.actionName === "decrement") step(-1)
  }

  const half = (by: Direction) => (
    <Pressable
      // For the finger only: VoiceOver has the element around both.
      accessible={false}
      accessibilityRole="button"
      testID={`${testID}-${by < 0 ? "decrease" : "increase"}`}
      onPress={() => step(by)}
      delayLongPress={HOLD_DELAY}
      onLongPress={() => {
        step(by)
        setHeld({ by, from: value })
      }}
      // Also when a scroll takes the touch, or when the finger slides off the button.
      onPressOut={() => setHeld(null)}
      style={({ pressed }) => [
        styles.half,
        pressed &&
          canStep(by) && { backgroundColor: StepperStyle.pressed[scheme] },
      ]}
    >
      <Sign by={by} isEnabled={canStep(by)} />
    </Pressable>
  )
  return (
    <View
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      accessibilityValue={{ min, max, now: value, text: valueLabel }}
      // Up and down come here for this role. `accessibilityActions` would add two actions to
      // the ones of VoiceOver, read with their English names.
      onAccessibilityAction={onAccessibilityAction}
      // Without it, a double tap of VoiceOver touches the middle, which is a button.
      onAccessibilityTap={() => {}}
      testID={testID}
      style={[
        styles.shape,
        {
          backgroundColor: StepperStyle.fill[scheme],
          borderRadius: StepperStyle.radius[isGlass() ? "glass" : "legacy"],
        },
      ]}
    >
      {half(-1)}
      <View
        style={[
          styles.divider,
          { backgroundColor: StepperStyle.divider[scheme] },
        ]}
      />
      {half(1)}
    </View>
  )
}

function Sign({ by, isEnabled }: { by: Direction; isEnabled: boolean }) {
  const line = { backgroundColor: useTheme().text }
  return (
    <View style={[styles.sign, !isEnabled && styles.disabled]}>
      <View style={[styles.line, line]} />
      {by > 0 ? <View style={[styles.line, styles.upright, line]} /> : null}
    </View>
  )
}

const { length, thickness } = StepperStyle.glyph
const styles = StyleSheet.create({
  shape: {
    flexDirection: "row",
    alignItems: "center",
    width: StepperStyle.width,
    height: StepperStyle.height,
    borderCurve: "continuous",
    overflow: "hidden",
  },
  half: {
    flex: 1,
    height: StepperStyle.height,
    alignItems: "center",
    justifyContent: "center",
  },
  divider: { width: 1, height: StepperStyle.dividerHeight },
  sign: { width: length, height: length, justifyContent: "center" },
  line: { height: thickness, borderRadius: thickness / 2 },
  upright: {
    position: "absolute",
    width: length,
    transform: [{ rotate: "90deg" }],
  },
  disabled: { opacity: StepperStyle.disabledOpacity },
})
