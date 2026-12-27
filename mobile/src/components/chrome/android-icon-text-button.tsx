import {
  Icon as MaterialIcon,
  Row,
  Text as MaterialText,
  TextButton,
  useMaterialColors,
} from "@expo/ui/jetpack-compose"
import {
  defaultMinSize,
  padding,
  testID,
} from "@expo/ui/jetpack-compose/modifiers"

import {
  materialSymbolSource,
  type NativeMaterialSymbol,
} from "@/components/chrome/native-icons"

export type AndroidIconTextButtonContentProps = {
  icon: NativeMaterialSymbol
  /** Takes as many lines as it needs. */
  label: string
  onPress: () => void
  testID: string
}

const MIN_HEIGHT = 48
const ICON_SIZE = 18
const ICON_GAP = 8

/**
 * Android: a quiet action inside a Compose view that is already there, under the field that
 * it fills in. Its icon lines up with the one of `AndroidDateButtonContent`. Both take the
 * color that Material gives to words on the tint of a picked choice, where `primary` is too
 * weak for them.
 */
export function AndroidIconTextButtonContent({
  icon,
  label,
  onPress,
  testID: buttonTestID,
}: AndroidIconTextButtonContentProps) {
  const palette = useMaterialColors()
  return (
    <TextButton
      onClick={onPress}
      colors={{ contentColor: palette.onSecondaryContainer }}
      contentPadding={{ start: 12, top: 8, end: 12, bottom: 8 }}
      modifiers={[
        defaultMinSize({ minHeight: MIN_HEIGHT }),
        testID(buttonTestID),
      ]}
    >
      <Row verticalAlignment="center">
        <MaterialIcon
          source={materialSymbolSource(icon)}
          tint={palette.onSecondaryContainer}
          size={ICON_SIZE}
        />
        <MaterialText
          style={{ typography: "bodyMedium", letterSpacing: 0 }}
          modifiers={[padding(ICON_GAP, 0, 0, 0)]}
        >
          {label}
        </MaterialText>
      </Row>
    </TextButton>
  )
}
