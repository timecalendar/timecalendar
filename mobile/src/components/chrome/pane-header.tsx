import { Icon as MaterialIcon } from "@expo/ui/jetpack-compose"
import { SymbolView } from "expo-symbols"
import type { ReactNode } from "react"
import { Platform, Pressable, StyleSheet, View } from "react-native"

import { SeededComposeHost } from "@/components/chrome/compose-host"
import { type MenuAction, MenuView } from "@/components/chrome/expo-ui"
import type {
  HeaderMenu,
  HeaderMenuAction,
  HeaderToolbarAction,
} from "@/components/chrome/header-toolbar"
import {
  materialSymbolSource,
  type NativeIcon,
} from "@/components/chrome/native-icons"
import { usePaneContext } from "@/design/layout/pane-context"
import { Separator } from "@/design/list/separator"
import { ThemedText } from "@/design/text/themed-text"
import {
  IconSize,
  MinTouchTarget,
  Radii,
  Spacing,
  StateOpacity,
  useTheme,
} from "@/theme"

export type PaneHeaderProps = {
  title: string
  leading?: ReactNode
  actions?: readonly HeaderToolbarAction[] | undefined
  menu?: HeaderMenu | undefined
  onClose?: (() => void) | undefined
  closeAccessibilityLabel?: string | undefined
  testID?: string | undefined
}

const ACTION_BUTTON_SIZE = 34
const ACTION_HIT_SLOP = Math.ceil((MinTouchTarget - ACTION_BUTTON_SIZE) / 2)

const decorative = {
  accessible: false,
  accessibilityElementsHidden: true,
  importantForAccessibility: "no-hide-descendants",
} as const

function PaneActionGlyph({
  icon,
  size,
  color,
}: {
  icon: NativeIcon
  size: number
  color: string
}) {
  if (Platform.OS === "ios") {
    return (
      <SymbolView
        {...decorative}
        name={icon.ios}
        size={size}
        tintColor={color}
      />
    )
  }
  return (
    <SeededComposeHost matchContents>
      <MaterialIcon source={materialSymbolSource(icon.android)} tint={color} />
    </SeededComposeHost>
  )
}

function toMenuActions(menu: HeaderMenu): MenuAction[] {
  return menu.sections.map((section) => ({
    id: section.id,
    title: "",
    displayInline: true,
    subactions: section.actions.map((action) => {
      const attributes: { destructive?: boolean; disabled?: boolean } = {}
      if (action.destructive === true) attributes.destructive = true
      if (action.disabled === true) attributes.disabled = true
      return {
        id: action.id,
        title: action.label,
        ...(action.icon !== undefined ? { image: action.icon.ios } : {}),
        ...(action.checked === true ? { state: "on" as const } : {}),
        ...(Object.keys(attributes).length > 0 ? { attributes } : {}),
      }
    }),
  }))
}

function findMenuAction(
  menu: HeaderMenu,
  id: string,
): HeaderMenuAction | undefined {
  for (const section of menu.sections) {
    const match = section.actions.find((action) => action.id === id)
    if (match !== undefined) return match
  }
  return undefined
}

/**
 * Inline navigation bar for composable feature views rendered inside a
 * workspace pane (`presentation="pane"`). Reuses the exact same
 * `HeaderToolbarAction` and `HeaderMenu` declarations as `<HeaderToolbar>` so
 * features define their actions once for both phone screens and tablet/Duo
 * panes.
 */
export function PaneHeader({
  title,
  leading,
  actions = [],
  menu,
  onClose,
  closeAccessibilityLabel,
  testID,
}: PaneHeaderProps) {
  const theme = useTheme()
  const pane = usePaneContext()
  const overflowIcon: NativeIcon = menu?.icon ?? {
    ios: "ellipsis",
    android: "more_vert",
  }
  const effectiveOnClose =
    pane.showCloseInHeader === false ? undefined : onClose

  return (
    <View
      testID={testID}
      style={[styles.container, { backgroundColor: theme.calendarChrome }]}
    >
      <View style={styles.row}>
        {pane.leadingAccessory !== undefined || leading !== undefined ? (
          <View style={styles.leading}>
            {pane.leadingAccessory}
            {leading}
          </View>
        ) : null}
        <ThemedText
          type="headline"
          numberOfLines={1}
          accessibilityRole="header"
          style={styles.title}
        >
          {title}
        </ThemedText>
        <View style={styles.trailing}>
          {actions.map((action) => (
            <Pressable
              key={action.testID}
              testID={action.testID}
              accessibilityRole="button"
              accessibilityLabel={action.accessibilityLabel}
              disabled={action.disabled === true}
              hitSlop={ACTION_HIT_SLOP}
              onPress={action.onPress}
              android_ripple={{ color: theme.ripple, foreground: true }}
              style={({ pressed }) => [
                styles.iconButton,
                { backgroundColor: theme.backgroundElement },
                action.disabled === true && styles.disabled,
                pressed && Platform.OS === "ios" && styles.pressed,
              ]}
            >
              <PaneActionGlyph
                icon={action.icon}
                size={IconSize.medium}
                color={theme.text}
              />
            </Pressable>
          ))}
          {menu !== undefined ? (
            <MenuView
              testID={menu.testID}
              actions={toMenuActions(menu)}
              onPressAction={({ nativeEvent }) => {
                findMenuAction(menu, nativeEvent.event)?.onPress()
              }}
            >
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={menu.accessibilityLabel}
                hitSlop={ACTION_HIT_SLOP}
                android_ripple={{ color: theme.ripple, foreground: true }}
                style={({ pressed }) => [
                  styles.iconButton,
                  { backgroundColor: theme.backgroundElement },
                  pressed && Platform.OS === "ios" && styles.pressed,
                ]}
              >
                <PaneActionGlyph
                  icon={overflowIcon}
                  size={IconSize.medium}
                  color={theme.text}
                />
              </Pressable>
            </MenuView>
          ) : null}
          {effectiveOnClose !== undefined ? (
            <Pressable
              testID={testID !== undefined ? `${testID}-close` : "pane-close"}
              accessibilityRole="button"
              accessibilityLabel={closeAccessibilityLabel ?? title}
              hitSlop={ACTION_HIT_SLOP}
              onPress={effectiveOnClose}
              android_ripple={{ color: theme.ripple, foreground: true }}
              style={({ pressed }) => [
                styles.iconButton,
                { backgroundColor: theme.backgroundElement },
                pressed && Platform.OS === "ios" && styles.pressed,
              ]}
            >
              <PaneActionGlyph
                icon={{ ios: "xmark", android: "close" }}
                size={IconSize.small + Spacing.half}
                color={theme.textSecondary}
              />
            </Pressable>
          ) : null}
        </View>
      </View>
      <Separator color={theme.calendarGridLine} />
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    width: "100%",
  },
  row: {
    minHeight: MinTouchTarget + Spacing.one,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.one,
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.two,
  },
  leading: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.one + Spacing.half,
  },
  title: {
    flex: 1,
  },
  trailing: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.one + Spacing.half,
  },
  iconButton: {
    width: ACTION_BUTTON_SIZE,
    height: ACTION_BUTTON_SIZE,
    borderRadius: Radii.pill,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  pressed: {
    opacity: StateOpacity.pressed,
  },
  disabled: {
    opacity: StateOpacity.disabled,
  },
})
