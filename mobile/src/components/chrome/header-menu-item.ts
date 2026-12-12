import type {
  NativeStackHeaderItemMenu,
  NativeStackHeaderItemMenuAction,
  NativeStackHeaderItemMenuSubmenu,
} from "expo-router"

import type { MenuAction } from "@/components/chrome/expo-ui"

type NativeMenuElement =
  | NativeStackHeaderItemMenuAction
  | NativeStackHeaderItemMenuSubmenu

/**
 * A text bar button in the iOS navigation bar that opens a native UIKit
 * `UIMenu` (react-native-screens `unstable_header{Left,Right}Items`), built
 * from the same `MenuAction` tree a `MenuView` takes.
 *
 * Use this, not a `MenuView`, for a menu in the iOS navigation bar: a
 * `MenuView` there is a SwiftUI `Menu` in a hosting view that
 * react-native-screens reparents into the bar, and its item taps can be lost
 * on the way back to JS. A bar item's `UIAction` calls back by menu id, looked
 * up in the latest options when it fires, so a re-render never strands it.
 *
 * Every level is multi-selectable so UIKit never toggles a checkmark on its
 * own: `state` is the only source of a checkmark, and it follows JS.
 */
export function headerMenuItem({
  label,
  accessibilityLabel,
  accessibilityHint,
  identifier,
  tintColor,
  actions,
  onPressAction,
}: {
  label: string
  accessibilityLabel: string
  accessibilityHint?: string | undefined
  identifier: string
  tintColor?: string | undefined
  actions: readonly MenuAction[]
  onPressAction: (id: string) => void
}): NativeStackHeaderItemMenu {
  return {
    type: "menu",
    label,
    accessibilityLabel,
    ...(accessibilityHint !== undefined && { accessibilityHint }),
    identifier,
    ...(tintColor !== undefined && { tintColor }),
    menu: {
      multiselectable: true,
      items: nativeMenuElements(actions, onPressAction),
    },
  }
}

function nativeMenuElements(
  actions: readonly MenuAction[],
  onPressAction: (id: string) => void,
): NativeMenuElement[] {
  return actions.flatMap((action): NativeMenuElement[] => {
    if (action.attributes?.hidden === true) return []
    const id = action.id ?? action.title
    const icon =
      typeof action.image === "string"
        ? { icon: { type: "sfSymbol" as const, name: action.image } }
        : {}
    if (action.subactions !== undefined && action.subactions.length > 0) {
      return [
        {
          type: "submenu",
          label: action.title,
          ...icon,
          inline: action.displayInline === true,
          multiselectable: true,
          items: nativeMenuElements(action.subactions, onPressAction),
        },
      ]
    }
    return [
      {
        type: "action",
        label: action.title,
        ...icon,
        ...(action.state !== undefined && { state: action.state }),
        disabled: action.attributes?.disabled === true,
        destructive: action.attributes?.destructive === true,
        onPress: () => onPressAction(id),
      },
    ]
  })
}
