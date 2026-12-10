import type { NativeStackNavigationOptions } from "expo-router"
import { createElement, type ReactNode } from "react"
import { Pressable, Text, View } from "react-native"

// An inspectable stand-in for expo-router's <Stack.Screen> / <Stack.Toolbar>:
// toolbar items render as plain views carrying their native props, and the
// options a <Stack.Screen> declares are merged into `screenOptions`.
export const stackToolbarMock = {
  screenOptions: {} as NativeStackNavigationOptions,
  reset() {
    stackToolbarMock.screenOptions = {}
  },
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
}

// Native-only props the RN host views do not type, kept for assertions.
const nativeProps = (props: Record<string, unknown>) => props

const host = {
  toolbar: ({ placement, children }: ItemProps) =>
    createElement(
      View,
      { testID: `toolbar-${placement ?? "bottom"}` },
      children,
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
      props.children,
    ),
  menuAction: (props: ItemProps) =>
    createElement(
      Pressable,
      {
        accessibilityRole: "menuitem",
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

export const mockStack = {
  Screen: host.screen,
  Toolbar: Object.assign(host.toolbar, {
    Button: host.button,
    Menu: host.menu,
    MenuAction: host.menuAction,
    View: host.view,
  }),
}
