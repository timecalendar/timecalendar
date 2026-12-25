import { Icon as MaterialIcon, IconButton } from "@expo/ui/jetpack-compose"
import { offset, size, testID } from "@expo/ui/jetpack-compose/modifiers"

import {
  materialSymbolSource,
  type NativeMaterialSymbol,
} from "@/components/chrome/native-icons"
import { useTheme } from "@/theme"

const TARGET_SIZE = 48
const SYMBOL_SIZE = 24
// The native toolbar ends 16 dp from the edge of the screen, on the margin of the
// page. A symbol centered in its target stands this much further in.
const SYMBOL_TO_MARGIN = (TARGET_SIZE - SYMBOL_SIZE) / 2

/**
 * Android: every icon button of a native header. `onEndMargin` is for the buttons
 * of a right side that ends with an icon: their symbols move to the end of their
 * targets, so that the last one stands on the 16 dp margin of the page, across from
 * the back arrow, and the others keep their distance to it. The target does not
 * move, because the toolbar takes no touch outside of its margin. Beside the native
 * search icon, which holds the edge itself, a button keeps its symbol centered.
 */
export function AndroidHeaderIconButton({
  symbol,
  accessibilityLabel,
  onPress,
  disabled = false,
  onEndMargin = false,
  testID: buttonTestID,
}: {
  symbol: NativeMaterialSymbol
  accessibilityLabel: string
  onPress: () => void
  disabled?: boolean | undefined
  onEndMargin?: boolean | undefined
  testID: string
}) {
  const theme = useTheme()
  return (
    <IconButton
      enabled={!disabled}
      onClick={onPress}
      colors={{ contentColor: theme.text }}
      modifiers={[
        testID(buttonTestID),
        // Material draws a circle of 40 dp in the target of 48, and would cut the
        // symbol at its edge.
        ...(onEndMargin ? [size(TARGET_SIZE, TARGET_SIZE)] : []),
      ]}
    >
      <MaterialIcon
        source={materialSymbolSource(symbol)}
        contentDescription={accessibilityLabel}
        size={SYMBOL_SIZE}
        modifiers={onEndMargin ? [offset(SYMBOL_TO_MARGIN, 0)] : []}
      />
    </IconButton>
  )
}
