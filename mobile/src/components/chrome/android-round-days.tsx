import {
  Column,
  FilledIconToggleButton,
  Row,
  Text as MaterialText,
} from "@expo/ui/jetpack-compose"
import { fillMaxWidth, size, testID } from "@expo/ui/jetpack-compose/modifiers"
import type { ReactNode } from "react"
import { StyleSheet, useWindowDimensions } from "react-native"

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
// reach into the margins of the page, so that the circles stand on them.
const TARGET_SIZE = 48
const TARGET_MARGIN = 4
const SPREAD_TARGET = 56
const PAGE_MARGIN = Spacing.three

// Seven targets, less what the outer two take of the margins.
const ONE_LINE_WINDOW = 7 * TARGET_SIZE - 2 * TARGET_MARGIN + 2 * PAGE_MARGIN

// With the largest text a letter needs a wider circle, and seven of them two lines.
const LARGE_CIRCLE = 56
const LARGE_GAP = Spacing.three
const FIRST_LINE = 4

/**
 * Android only: the days of a week as the round toggle buttons of Material, on one
 * line. They go on two lines with the largest text, and in a window too narrow for
 * seven targets of 48 dp. The last picked day stays picked: a week without a day is
 * no answer.
 */
export function AndroidRoundDays({
  days,
  picked,
  onChange,
  testID: groupTestID,
}: AndroidRoundDaysProps) {
  const isLarge = useIsAccessibilityTextSize()
  const { width } = useWindowDimensions()
  const isOneLine = !isLarge && width >= ONE_LINE_WINDOW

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

  return (
    <SeededComposeHost matchContents={{ vertical: true }} style={styles.host}>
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
          <Line>{buttons(days.slice(0, FIRST_LINE))}</Line>
          <Line>{buttons(days.slice(FIRST_LINE))}</Line>
        </Column>
      )}
    </SeededComposeHost>
  )
}

function Line({ children }: { children: ReactNode }) {
  return <Row horizontalArrangement={{ spacedBy: LARGE_GAP }}>{children}</Row>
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
  host: {
    alignSelf: "stretch",
    maxWidth: 7 * SPREAD_TARGET,
    marginHorizontal: -TARGET_MARGIN,
  },
})
