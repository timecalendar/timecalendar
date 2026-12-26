import {
  Column,
  FilledIconToggleButton,
  Row,
  Text as MaterialText,
} from "@expo/ui/jetpack-compose"
import { fillMaxWidth, size, testID } from "@expo/ui/jetpack-compose/modifiers"
import { useState } from "react"
import { StyleSheet, View } from "react-native"

import { SeededComposeHost } from "@/components/chrome/compose-host"
import { composeSemantics } from "@/components/chrome/compose-semantics"
import { Spacing, useIsAccessibilityTextSize, useTheme } from "@/theme"

export type AndroidRoundDay = {
  day: number
  /** One or two letters. */
  letter: string
  /** The whole day, "Monday": the name of the button. */
  name: string
}

export type AndroidRoundDaysProps = {
  /** The seven days, in the order of the week of the student. */
  days: readonly AndroidRoundDay[]
  picked: readonly number[]
  /** Always gets at least one day, and the days in the order of `days`. */
  onChange: (picked: number[]) => void
  testID: string
}

// Material draws a circle of 40 dp in a target of 48. The first and the last target
// reach into the margins around the days, so that the circles stand on them.
const TARGET_SIZE = 48
const TARGET_MARGIN = 4
const SPREAD_TARGET = 56

// A measure in dp is a number of pixels, divided: it can fall a hair short.
const HAIR = 0.1

// With the largest text a letter needs a wider circle, and seven of them two lines.
const LARGE_CIRCLE = 56
const MOST_PER_LINE = 4
const SMALLEST_GAP = Spacing.one
const LARGEST_GAP = Spacing.three

const between = (least: number, value: number, most: number) =>
  Math.max(least, Math.min(value, most))

// Several lines. Where they have little room the gaps shrink, then the circles down to
// a target, then a line holds fewer days.
function linesIn(room: number, isLarge: boolean) {
  const perLine = between(
    1,
    Math.floor((room + HAIR) / TARGET_SIZE),
    MOST_PER_LINE,
  )
  const gaps = Math.max(1, perLine - 1)
  const target = between(
    TARGET_SIZE,
    (room - gaps * SMALLEST_GAP) / perLine,
    isLarge ? LARGE_CIRCLE : TARGET_SIZE,
  )
  const gap = between(0, (room - perLine * target) / gaps, LARGEST_GAP)
  return { perLine, target, gap }
}

/**
 * Android only: the days of a week as the round toggle buttons of Material, on one
 * line. They go on two lines with the largest text, and where they do not have the
 * room of seven targets of 48 dp: a phone of 360 dp has it with margins of 16, and
 * not with those of `RootPage`. The last picked day stays picked: a week without a
 * day is no answer.
 */
export function AndroidRoundDays({
  days,
  picked,
  onChange,
  testID: groupTestID,
}: AndroidRoundDaysProps) {
  const isLarge = useIsAccessibilityTextSize()
  // Measured, for the margins differ from one page to the next. Nothing is drawn
  // before: a target is never laid over another, even for a moment.
  const [room, setRoom] = useState<number | null>(null)
  const isOneLine = !isLarge && room !== null && room + HAIR >= 7 * TARGET_SIZE
  const { perLine, target, gap } = linesIn(room ?? 0, isLarge)
  const starts = days.flatMap((_day, index) =>
    index % perLine === 0 ? [index] : [],
  )

  const pickedDays = new Set(picked)

  const toggle = (toggled: number) => {
    const next = days.flatMap(({ day }) =>
      pickedDays.has(day) !== (day === toggled) ? [day] : [],
    )
    if (next.length > 0) onChange(next)
  }

  const buttons = (shown: readonly AndroidRoundDay[]) =>
    shown.map(({ day, letter, name }) => (
      <RoundDay
        key={day}
        letter={letter}
        name={name}
        isPicked={pickedDays.has(day)}
        circle={isLarge ? target : undefined}
        onPress={() => toggle(day)}
        testID={`${groupTestID}-${day}`}
      />
    ))

  return (
    <View
      testID={`${groupTestID}-room`}
      style={styles.room}
      onLayout={(event) => setRoom(event.nativeEvent.layout.width)}
    >
      {room === null ? null : (
        <SeededComposeHost matchContents={{ vertical: true }}>
          {isOneLine ? (
            <Row
              horizontalArrangement="spaceBetween"
              modifiers={[fillMaxWidth(), testID(groupTestID)]}
            >
              {buttons(days)}
            </Row>
          ) : (
            <Column
              verticalArrangement={{ spacedBy: Spacing.two }}
              modifiers={[fillMaxWidth(), testID(groupTestID)]}
            >
              {starts.map((start) => (
                <Row key={start} horizontalArrangement={{ spacedBy: gap }}>
                  {buttons(days.slice(start, start + perLine))}
                </Row>
              ))}
            </Column>
          )}
        </SeededComposeHost>
      )}
    </View>
  )
}

function RoundDay({
  letter,
  name,
  isPicked,
  circle,
  onPress,
  testID: dayTestID,
}: {
  letter: string
  name: string
  isPicked: boolean
  /** Its size, when it is not the one of Material. */
  circle: number | undefined
  onPress: () => void
  testID: string
}) {
  const theme = useTheme()
  return (
    <FilledIconToggleButton
      checked={isPicked}
      onCheckedChange={onPress}
      colors={{
        containerColor: theme.backgroundElement,
        contentColor: theme.text,
        checkedContainerColor: theme.primaryStrong,
        checkedContentColor: theme.onPrimary,
      }}
      modifiers={[testID(dayTestID), ...(circle ? [size(circle, circle)] : [])]}
    >
      <MaterialText
        maxLines={1}
        style={{ typography: "labelLarge" }}
        modifiers={[composeSemantics({ contentDescription: name })]}
      >
        {letter}
      </MaterialText>
    </FilledIconToggleButton>
  )
}

const styles = StyleSheet.create({
  room: {
    alignSelf: "stretch",
    maxWidth: 7 * SPREAD_TARGET,
    marginHorizontal: -TARGET_MARGIN,
    // One line, held before the days are drawn.
    minHeight: TARGET_SIZE,
  },
})
