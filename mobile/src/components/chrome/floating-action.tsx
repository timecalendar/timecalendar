import {
  ExtendedFloatingActionButton,
  FloatingActionButton,
  Icon as MaterialIcon,
  Text as MaterialText,
} from "@expo/ui/jetpack-compose"
import { testID } from "@expo/ui/jetpack-compose/modifiers"
import { Platform, StyleSheet } from "react-native"

import {
  SeededComposeHost,
  useBottomSystemInset,
} from "@/components/chrome/compose-host"
import {
  materialSymbolSource,
  type NativeIcon,
} from "@/components/chrome/native-icons"
import { Spacing } from "@/theme"

export type FloatingActionProps = {
  icon: NativeIcon
  label: string
  testID: string
  onPress: () => void
  // The M3 extended FAB: the label shows beside the icon. For a screen whose
  // one primary action is worth spelling out ("Add task").
  extended?: boolean | undefined
}

// iOS adds through the navigation bar; only Material pages carry a FAB.
export function FloatingAction({
  icon,
  label,
  testID: fabTestID,
  onPress,
  extended = false,
}: FloatingActionProps) {
  const bottomInset = useBottomSystemInset()
  if (Platform.OS === "ios") return null
  return (
    <SeededComposeHost
      matchContents
      // Lift above Android's edge-to-edge gesture bar.
      style={[styles.floatingAction, { bottom: Spacing.three + bottomInset }]}
    >
      {extended ? (
        <ExtendedFloatingActionButton
          onClick={onPress}
          modifiers={[testID(fabTestID)]}
        >
          <ExtendedFloatingActionButton.Icon>
            {/* The visible label names the button; the icon stays silent. */}
            <MaterialIcon
              source={materialSymbolSource(icon.android)}
              size={24}
            />
          </ExtendedFloatingActionButton.Icon>
          <ExtendedFloatingActionButton.Text>
            <MaterialText maxLines={1}>{label}</MaterialText>
          </ExtendedFloatingActionButton.Text>
        </ExtendedFloatingActionButton>
      ) : (
        <FloatingActionButton onClick={onPress} modifiers={[testID(fabTestID)]}>
          <FloatingActionButton.Icon>
            <MaterialIcon
              source={materialSymbolSource(icon.android)}
              contentDescription={label}
              size={24}
            />
          </FloatingActionButton.Icon>
        </FloatingActionButton>
      )}
    </SeededComposeHost>
  )
}

const styles = StyleSheet.create({
  floatingAction: {
    position: "absolute",
    right: Spacing.three,
  },
})
