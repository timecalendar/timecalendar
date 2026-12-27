import {
  Column,
  Icon as MaterialIcon,
  OutlinedButton,
  Row,
  Shape,
  Text as MaterialText,
  useMaterialColors,
} from "@expo/ui/jetpack-compose"
import { padding, testID } from "@expo/ui/jetpack-compose/modifiers"

import { composeSemantics } from "@/components/chrome/compose-semantics"
import { materialSymbolSource } from "@/components/chrome/native-icons"

export type AndroidDateButtonContentProps = {
  label: string
  /** The date as it is written. */
  value: string
  /** Opens the calendar of the system. */
  onPress: () => void
  testID: string
}

const ICON_SIZE = 18
const ICON_GAP = 8
const RADIUS = 4

/**
 * Android: a date inside a Compose view that is already there, such as a dialog. It has the
 * frame of a text field, and nobody types in it: it opens the calendar of the system.
 */
export function AndroidDateButtonContent({
  label,
  value,
  onPress,
  testID: buttonTestID,
}: AndroidDateButtonContentProps) {
  const palette = useMaterialColors()
  return (
    <Column>
      <MaterialText
        color={palette.onSurfaceVariant}
        style={{ typography: "bodySmall", letterSpacing: 0 }}
      >
        {label}
      </MaterialText>
      <OutlinedButton
        onClick={onPress}
        colors={{ contentColor: palette.onSurface }}
        shape={Shape.RoundedCorner({
          cornerRadii: {
            topStart: RADIUS,
            topEnd: RADIUS,
            bottomStart: RADIUS,
            bottomEnd: RADIUS,
          },
        })}
        contentPadding={{ start: 12, top: 8, end: 12, bottom: 8 }}
        modifiers={[testID(buttonTestID)]}
      >
        <Row verticalAlignment="center">
          <MaterialIcon
            source={materialSymbolSource("calendar_month")}
            size={ICON_SIZE}
          />
          <MaterialText
            style={{ typography: "bodyLarge", letterSpacing: 0 }}
            modifiers={[
              padding(ICON_GAP, 0, 0, 0),
              composeSemantics({ contentDescription: `${label}, ${value}` }),
            ]}
          >
            {value}
          </MaterialText>
        </Row>
      </OutlinedButton>
    </Column>
  )
}
