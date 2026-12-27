import { Stepper } from "@expo/ui/swift-ui"
import {
  accessibilityIdentifier,
  accessibilityValue,
  labelsHidden,
} from "@expo/ui/swift-ui/modifiers"

import { useResolvedScheme } from "@/components/chrome/compose-host"
import { SwiftControlHost } from "@/components/chrome/swift-control-host"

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

/**
 * iPhone: the two buttons of the system that change a small number one by one, or fast
 * while they are held. They draw no text. Android has `AndroidNumberField`.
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
  return (
    <SwiftControlHost matchContents colorScheme={useResolvedScheme()}>
      {/* The label is hidden, but it is still the name. An accessibility label would say it
          a second time. */}
      <Stepper
        label={label}
        value={value}
        min={min}
        max={max}
        onValueChange={onChange}
        modifiers={[
          labelsHidden(),
          accessibilityIdentifier(testID),
          accessibilityValue(valueLabel),
        ]}
      />
    </SwiftControlHost>
  )
}
