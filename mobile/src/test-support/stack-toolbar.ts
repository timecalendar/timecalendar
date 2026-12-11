import type { NativeStackNavigationOptions } from "expo-router"
import { Children, createElement, isValidElement, type ReactNode } from "react"
import { Pressable, Text, View } from "react-native"

// An inspectable stand-in for expo-router's <Stack.Screen> / <Stack.Toolbar>:
// toolbar items render as plain views carrying their native props, and the
// options a <Stack.Screen> declares are merged into `screenOptions`.
export const stackToolbarMock = {
  screenOptions: {} as NativeStackNavigationOptions,
  // The props of the last <Stack.SearchBar> rendered, null when none is.
  searchBar: null as SearchBarProps | null,
  reset() {
    stackToolbarMock.screenOptions = {}
    stackToolbarMock.searchBar = null
  },
}

type SearchBarProps = {
  placeholder?: string
  onChangeText?: (event: { nativeEvent: { text: string } }) => void
  onCancelButtonPress?: () => void
  onClose?: () => void
}

/** Types into the mocked native search field. */
export function typeInSearchBar(text: string) {
  stackToolbarMock.searchBar?.onChangeText?.({ nativeEvent: { text } })
}

type ItemProps = {
  children?: ReactNode
  placement?: string
  icon?: unknown
  accessibilityLabel?: string
  onPress?: () => void
  disabled?: boolean
  destructive?: boolean
  variant?: string
  tintColor?: unknown
  inline?: boolean
  isOn?: boolean
}

// Native-only props the RN host views do not type, kept for assertions.
const nativeProps = (props: Record<string, unknown>) => props

// Like expo-router ~58 on iOS (`processHeaderItemsForPlatform.ios`,
// `StackToolbarMenu`), keeps only the direct children whose element type is
// one of `allowed`: a wrapper component or a <Fragment> is dropped, never
// mounted, so a test sees exactly what the native bar would.
function directChildrenOfType(
  children: ReactNode,
  allowed: readonly unknown[],
): ReactNode[] {
  return Children.toArray(children).filter(
    (child) => isValidElement(child) && allowed.includes(child.type),
  )
}

const host = {
  toolbar: ({ placement, children }: ItemProps) =>
    createElement(
      View,
      { testID: `toolbar-${placement ?? "bottom"}` },
      directChildrenOfType(children, [host.button, host.menu, host.view]),
    ),
  button: (props: ItemProps) =>
    createElement(Pressable, {
      testID: `toolbar-button-${String(props.icon)}`,
      accessibilityRole: "button",
      accessibilityLabel: props.accessibilityLabel,
      accessibilityState: { disabled: props.disabled === true },
      disabled: props.disabled,
      onPress: props.onPress,
      ...nativeProps({ variant: props.variant, tintColor: props.tintColor }),
    }),
  menu: (props: ItemProps) =>
    createElement(
      View,
      {
        testID: props.inline ? "toolbar-menu-inline" : "toolbar-menu",
        accessibilityLabel: props.accessibilityLabel,
        ...nativeProps({ icon: props.icon }),
      },
      directChildrenOfType(props.children, [host.menuAction, host.menu]),
    ),
  menuAction: (props: ItemProps) =>
    createElement(
      Pressable,
      {
        accessibilityRole: "menuitem",
        ...(props.isOn === undefined
          ? {}
          : { accessibilityState: { checked: props.isOn } }),
        onPress: props.onPress,
        disabled: props.disabled,
        ...nativeProps({ destructive: props.destructive, icon: props.icon }),
      },
      createElement(Text, null, props.children),
    ),
  view: ({ children }: ItemProps) =>
    createElement(View, { testID: "toolbar-view" }, children),
  screen: ({ options }: { options?: NativeStackNavigationOptions }) => {
    stackToolbarMock.screenOptions = {
      ...stackToolbarMock.screenOptions,
      ...options,
    }
    return null
  },
}

// Records its props while mounted, like the header's native search field.
function SearchBar(props: SearchBarProps) {
  stackToolbarMock.searchBar = props
  return createElement(View, { testID: "stack-search-bar" })
}

export const mockStack = {
  Screen: host.screen,
  SearchBar,
  Toolbar: Object.assign(host.toolbar, {
    Button: host.button,
    Menu: host.menu,
    MenuAction: host.menuAction,
    View: host.view,
  }),
}
