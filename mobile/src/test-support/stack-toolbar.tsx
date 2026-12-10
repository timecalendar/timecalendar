import type { NativeStackNavigationOptions } from "expo-router"
import type { ReactNode } from "react"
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
  icon?: unknown
  accessibilityLabel?: string
  onPress?: () => void
  disabled?: boolean
  destructive?: boolean
  variant?: string
  tintColor?: unknown
  inline?: boolean
}

function Toolbar({
  placement,
  children,
}: {
  placement?: string
  children?: ReactNode
}) {
  return <View testID={`toolbar-${placement ?? "bottom"}`}>{children}</View>
}

function ToolbarButton(props: ItemProps) {
  return (
    <Pressable
      testID={`toolbar-button-${String(props.icon)}`}
      accessibilityRole="button"
      accessibilityLabel={props.accessibilityLabel}
      accessibilityState={{ disabled: props.disabled === true }}
      disabled={props.disabled}
      onPress={props.onPress}
      {...{ variant: props.variant, tintColor: props.tintColor }}
    />
  )
}

function ToolbarMenu(props: ItemProps) {
  return (
    <View
      testID={props.inline ? "toolbar-menu-inline" : "toolbar-menu"}
      accessibilityLabel={props.accessibilityLabel}
      {...{ icon: props.icon }}
    >
      {props.children}
    </View>
  )
}

function ToolbarMenuAction(props: ItemProps) {
  return (
    <Pressable
      accessibilityRole="menuitem"
      onPress={props.onPress}
      disabled={props.disabled}
      {...{ destructive: props.destructive, icon: props.icon }}
    >
      <Text>{props.children}</Text>
    </Pressable>
  )
}

function ToolbarView({ children }: { children?: ReactNode }) {
  return <View testID="toolbar-view">{children}</View>
}

function Screen({ options }: { options?: NativeStackNavigationOptions }) {
  stackToolbarMock.screenOptions = {
    ...stackToolbarMock.screenOptions,
    ...options,
  }
  return null
}

export const mockStack = {
  Screen,
  Toolbar: Object.assign(Toolbar, {
    Button: ToolbarButton,
    Menu: ToolbarMenu,
    MenuAction: ToolbarMenuAction,
    View: ToolbarView,
  }),
}
