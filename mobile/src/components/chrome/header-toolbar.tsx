import {
  DropdownMenu,
  DropdownMenuItem,
  HorizontalDivider,
  Icon as MaterialIcon,
  Row,
  Text as MaterialText,
} from "@expo/ui/jetpack-compose"
import { testID } from "@expo/ui/jetpack-compose/modifiers"
import { Stack } from "expo-router"
// expo-router ~58 ships its own React Navigation fork (`@react-navigation/*` is
// not a dependency and is lint-banned); this is the context its <Stack.Screen>
// reads the screen's navigation from. Read as an optional context, not through
// `useNavigation()`, so a toolbar rendered outside a navigator is a no-op.
import { NavigationContext } from "expo-router/build/react-navigation/core/NavigationContext.js"
import {
  Fragment,
  type ReactNode,
  useContext,
  useLayoutEffect,
  useState,
} from "react"
import { Platform } from "react-native"

import { SeededComposeHost } from "@/components/chrome/compose-host"
import { AndroidHeaderIconButton } from "@/components/chrome/header-icon-button"
import {
  materialSymbolSource,
  type NativeIcon,
} from "@/components/chrome/native-icons"
import { useTheme } from "@/theme"

// The screen's native header actions: icon buttons and the `•••` overflow
// menu (decision 3A). Two native implementations behind one declaration:
//
//   iOS      <Stack.Toolbar> + <Stack.Toolbar.Button> / <Stack.Toolbar.Menu>:
//            UIBarButtonItems with a UIMenu, grouped sections as inline
//            submenus (the system draws the separators), destructive actions
//            in system red.
//   Android  Compose M3 `IconButton`s and a `DropdownMenu` in a
//            <SeededComposeHost> set as `headerRight`. Not
//            <Stack.Toolbar.Button>: expo-router ~58 renders it as `null` on
//            Android unless it gets an image source, cannot render a text
//            label, ignores `variant`, and uses an unseeded Compose `Host`.

export type HeaderMenuAction = {
  id: string
  label: string
  icon?: NativeIcon | undefined
  destructive?: boolean | undefined
  disabled?: boolean | undefined
  // A selectable option (a filter or sort): drawn with a checkmark when true.
  checked?: boolean | undefined
  onPress: () => void
}

export type HeaderMenuSection = {
  id: string
  actions: readonly HeaderMenuAction[]
}

export type HeaderMenu = {
  accessibilityLabel: string
  // The trigger glyph; the `•••` overflow when omitted.
  icon?: NativeIcon | undefined
  sections: readonly HeaderMenuSection[]
  testID: string
}

export type HeaderToolbarAction = {
  icon: NativeIcon
  accessibilityLabel: string
  onPress: () => void
  disabled?: boolean | undefined
  testID: string
}

export type HeaderToolbarProps = {
  actions?: readonly HeaderToolbarAction[] | undefined
  menu?: HeaderMenu | undefined
  /**
   * Set with a `Stack.SearchBar`: Android puts its search icon after these
   * buttons, on the edge, so they keep their place beside it.
   */
  besideSearch?: boolean | undefined
}

const overflowIcon: NativeIcon = { ios: "ellipsis", android: "more_vert" }

export function HeaderToolbar({
  actions = [],
  menu,
  besideSearch = false,
}: HeaderToolbarProps) {
  if (Platform.OS === "ios") {
    return (
      <Stack.Toolbar placement="right">
        {actions.map((action) => (
          <Stack.Toolbar.Button
            key={action.testID}
            icon={action.icon.ios}
            accessibilityLabel={action.accessibilityLabel}
            disabled={action.disabled === true}
            onPress={action.onPress}
          />
        ))}
        {menu ? renderIosHeaderMenu(menu) : null}
      </Stack.Toolbar>
    )
  }
  return (
    <AndroidHeaderToolbar
      actions={actions}
      menu={menu}
      onEndMargin={!besideSearch}
    />
  )
}

// setOptions merges, so clearing a side needs an explicit `undefined` (which
// exactOptionalPropertyTypes omits on NativeStackNavigationOptions).
const cleared = undefined as never

// expo-router's <Stack.Screen> calls `navigation.setOptions(options)` and never
// undoes it, so a screen that conditionally unmounts its <HeaderToolbar> would
// keep the stale actions (and their stale closures) in the header. iOS has no
// such leak: <Stack.Toolbar> clears its items on unmount. The cleanup is a
// LAYOUT effect so it runs in the commit's mutation phase, before a toolbar
// mounted in the same commit sets its own `headerRight`.
function AndroidHeaderToolbar({
  actions,
  menu,
  onEndMargin,
}: {
  actions: readonly HeaderToolbarAction[]
  menu: HeaderMenu | undefined
  onEndMargin: boolean
}) {
  const navigation = useContext(NavigationContext)
  useLayoutEffect(
    () => () => navigation?.setOptions({ headerRight: undefined }),
    [navigation],
  )
  if (actions.length === 0 && !menu) {
    return <Stack.Screen options={{ headerRight: cleared }} />
  }
  return (
    <Stack.Screen
      options={{
        headerRight: () => (
          <AndroidHeaderBar>
            <AndroidHeaderActions actions={actions} onEndMargin={onEndMargin} />
            {menu ? (
              <AndroidHeaderMenu menu={menu} onEndMargin={onEndMargin} />
            ) : null}
          </AndroidHeaderBar>
        ),
      }}
    />
  )
}

// expo-router builds the native bar items by reading the *direct* children
// of <Stack.Toolbar> and <Stack.Toolbar.Menu> by element type
// (`processHeaderItemsForPlatform.ios`, `StackToolbarMenu`): it never mounts
// a custom component, and `Children.toArray` does not unwrap a <Fragment>.
// So the menu is built by plain functions returning the expo-router elements
// themselves (and flat arrays of them), never by wrapper components.
export function renderIosHeaderMenu(menu: HeaderMenu) {
  const grouped = menu.sections.length > 1
  return (
    <Stack.Toolbar.Menu
      key={menu.testID}
      icon={(menu.icon ?? overflowIcon).ios}
      accessibilityLabel={menu.accessibilityLabel}
    >
      {grouped
        ? menu.sections.map((section) => (
            <Stack.Toolbar.Menu key={section.id} inline title="">
              {renderIosMenuActions(section.actions)}
            </Stack.Toolbar.Menu>
          ))
        : menu.sections.flatMap((section) =>
            renderIosMenuActions(section.actions),
          )}
    </Stack.Toolbar.Menu>
  )
}

function renderIosMenuActions(actions: readonly HeaderMenuAction[]) {
  return actions.map((action) => (
    <Stack.Toolbar.MenuAction
      key={action.id}
      {...(action.icon ? { icon: action.icon.ios } : {})}
      destructive={action.destructive === true}
      disabled={action.disabled === true}
      {...(action.checked === undefined ? {} : { isOn: action.checked })}
      onPress={action.onPress}
    >
      {action.label}
    </Stack.Toolbar.MenuAction>
  ))
}

export function AndroidHeaderBar({ children }: { children: ReactNode }) {
  return (
    <SeededComposeHost matchContents>
      <Row verticalAlignment="center">{children}</Row>
    </SeededComposeHost>
  )
}

export function AndroidHeaderActions({
  actions,
  onEndMargin,
}: {
  actions: readonly HeaderToolbarAction[]
  onEndMargin: boolean
}) {
  return (
    <>
      {actions.map((action) => (
        <AndroidHeaderIconButton
          key={action.testID}
          symbol={action.icon.android}
          accessibilityLabel={action.accessibilityLabel}
          onPress={action.onPress}
          disabled={action.disabled}
          onEndMargin={onEndMargin}
          testID={action.testID}
        />
      ))}
    </>
  )
}

export function AndroidHeaderMenu({
  menu,
  onEndMargin = true,
}: {
  menu: HeaderMenu
  onEndMargin?: boolean
}) {
  const theme = useTheme()
  const [expanded, setExpanded] = useState(false)
  const choose = (action: HeaderMenuAction) => {
    setExpanded(false)
    action.onPress()
  }
  return (
    <DropdownMenu
      expanded={expanded}
      onDismissRequest={() => setExpanded(false)}
      modifiers={[testID(`${menu.testID}-menu`)]}
    >
      <DropdownMenu.Trigger>
        <AndroidHeaderIconButton
          symbol={(menu.icon ?? overflowIcon).android}
          accessibilityLabel={menu.accessibilityLabel}
          onPress={() => setExpanded(true)}
          onEndMargin={onEndMargin}
          testID={menu.testID}
        />
      </DropdownMenu.Trigger>
      <DropdownMenu.Items>
        {menu.sections.map((section, index) => (
          <Fragment key={section.id}>
            {index > 0 ? <HorizontalDivider /> : null}
            {section.actions.map((action) => (
              <DropdownMenuItem
                key={action.id}
                enabled={action.disabled !== true}
                onClick={() => choose(action)}
                {...(action.destructive
                  ? {
                      elementColors: {
                        textColor: theme.destructive,
                        leadingIconColor: theme.destructive,
                      },
                    }
                  : {})}
                modifiers={[testID(`${menu.testID}-${action.id}`)]}
              >
                <DropdownMenuItem.Text>
                  <MaterialText>{action.label}</MaterialText>
                </DropdownMenuItem.Text>
                {action.icon ? (
                  <DropdownMenuItem.LeadingIcon>
                    <MaterialIcon
                      source={materialSymbolSource(action.icon.android)}
                      size={24}
                    />
                  </DropdownMenuItem.LeadingIcon>
                ) : null}
                {action.checked ? (
                  <DropdownMenuItem.TrailingIcon>
                    <MaterialIcon
                      source={materialSymbolSource("check")}
                      size={24}
                    />
                  </DropdownMenuItem.TrailingIcon>
                ) : null}
              </DropdownMenuItem>
            ))}
          </Fragment>
        ))}
      </DropdownMenu.Items>
    </DropdownMenu>
  )
}
