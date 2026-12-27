import {
  Text as MaterialText,
  SegmentedButton,
  SingleChoiceSegmentedButtonRow,
} from "@expo/ui/jetpack-compose"
import {
  testID as composeTestID,
  fillMaxWidth,
} from "@expo/ui/jetpack-compose/modifiers"
import { Picker, Text } from "@expo/ui/swift-ui"
import {
  accessibilityIdentifier,
  pickerStyle,
  tag,
} from "@expo/ui/swift-ui/modifiers"
import { Platform, StyleSheet } from "react-native"

import { SeededComposeHost } from "@/components/chrome/compose-host"
import { SwiftControlHost } from "@/components/chrome/swift-control-host"

export type SegmentedControlOption<Value extends string> = {
  value: Value
  label: string
  testID: string
}

export type SegmentedControlProps<Value extends string> = {
  options: readonly SegmentedControlOption<Value>[]
  selectedValue: Value
  onValueChange: (value: Value) => void
  /** The control's spoken name ("Filter"). */
  accessibilityLabel: string
  testID: string
}

// A single choice among two to five peer views of the same content (All /
// Tasks / Exams). iOS renders SwiftUI's segmented Picker, the system
// UISegmentedControl with its iOS 26 capsule; Android renders the Material 3
// single-choice segmented button row (outlined segments, the checkmark on the
// selected one). Both fill the content lane and size their height to the
// control. The OS draws and themes the control (ADR 010): no brand tint.
export function SegmentedControl<Value extends string>(
  props: SegmentedControlProps<Value>,
) {
  return Platform.OS === "android" ? (
    <MaterialSegmentedControl {...props} />
  ) : (
    <SwiftSegmentedControl {...props} />
  )
}

function SwiftSegmentedControl<Value extends string>({
  options,
  selectedValue,
  onValueChange,
  accessibilityLabel,
  testID,
}: SegmentedControlProps<Value>) {
  const select = (value: string | number | null) => {
    const option = options.find((candidate) => candidate.value === value)
    if (option) onValueChange(option.value)
  }
  return (
    <SwiftControlHost
      matchContents={{ vertical: true }}
      style={styles.host}
      testID={testID}
    >
      {/* The segmented style hides the label; VoiceOver still reads it. */}
      <Picker
        label={accessibilityLabel}
        selection={selectedValue}
        onSelectionChange={select}
        modifiers={[pickerStyle("segmented")]}
      >
        {options.map((option) => (
          <Text
            key={option.value}
            modifiers={[
              tag(option.value),
              accessibilityIdentifier(option.testID),
            ]}
          >
            {option.label}
          </Text>
        ))}
      </Picker>
    </SwiftControlHost>
  )
}

function MaterialSegmentedControl<Value extends string>({
  options,
  selectedValue,
  onValueChange,
  testID,
}: SegmentedControlProps<Value>) {
  return (
    <SeededComposeHost matchContents={{ vertical: true }} style={styles.host}>
      <SingleChoiceSegmentedButtonRow
        modifiers={[fillMaxWidth(), composeTestID(testID)]}
      >
        {options.map((option) => (
          <SegmentedButton
            key={option.value}
            selected={option.value === selectedValue}
            onClick={() => onValueChange(option.value)}
            modifiers={[composeTestID(option.testID)]}
          >
            <SegmentedButton.Label>
              <MaterialText maxLines={1} style={{ typography: "labelLarge" }}>
                {option.label}
              </MaterialText>
            </SegmentedButton.Label>
          </SegmentedButton>
        ))}
      </SingleChoiceSegmentedButtonRow>
    </SeededComposeHost>
  )
}

const styles = StyleSheet.create({
  host: { alignSelf: "stretch" },
})
