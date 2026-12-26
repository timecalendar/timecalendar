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
const FIRST_LINE = 4
const LARGEST_GAP = Spacing.three

// Two lines, with a smaller gap where four targets have little room.
function gapOnTwoLines(room: number, target: number): number {
  const gap = (room - FIRST_LINE * target) / (FIRST_LINE - 1)
  return Math.max(0, Math.min(LARGEST_GAP, gap))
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
  const target = isLarge ? LARGE_CIRCLE : TARGET_SIZE
  const isOneLine = !isLarge && room !== null && room + HAIR >= 7 * target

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
        isLarge={isLarge}
        onPress={() => toggle(day)}
        testID={`${groupTestID}-${day}`}
      />
    ))

  const line = (shown: readonly AndroidRoundDay[]) => (
    <Row horizontalArrangement={{ spacedBy: gapOnTwoLines(room ?? 0, target) }}>
      {buttons(shown)}
    </Row>
  )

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
              {line(days.slice(0, FIRST_LINE))}
              {line(days.slice(FIRST_LINE))}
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
  isLarge,
  onPress,
  testID: dayTestID,
}: {
  letter: string
  name: string
  isPicked: boolean
  isLarge: boolean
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
      modifiers={[
        testID(dayTestID),
        ...(isLarge ? [size(LARGE_CIRCLE, LARGE_CIRCLE)] : []),
      ]}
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
  },
})
