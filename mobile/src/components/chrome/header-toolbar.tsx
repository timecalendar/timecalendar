import {
  DropdownMenu,
  DropdownMenuItem,
  HorizontalDivider,
  Icon as MaterialIcon,
  IconButton,
  Row,
  Text as MaterialText,
} from "@expo/ui/jetpack-compose"
import { testID } from "@expo/ui/jetpack-compose/modifiers"
import { Stack } from "expo-router"
import { Fragment, type ReactNode, useState } from "react"
import { Platform } from "react-native"

import { SeededComposeHost } from "@/components/chrome/compose-host"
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
}

const overflowIcon: NativeIcon = { ios: "ellipsis", android: "more_vert" }

export function HeaderToolbar({ actions = [], menu }: HeaderToolbarProps) {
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
    <Stack.Screen
      options={{
        headerRight: () => (
          <AndroidHeaderBar>
            <AndroidHeaderActions actions={actions} />
            {menu ? <AndroidHeaderMenu menu={menu} /> : null}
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
}: {
  actions: readonly HeaderToolbarAction[]
}) {
  const theme = useTheme()
  return (
    <>
      {actions.map((action) => (
        <IconButton
          key={action.testID}
          enabled={action.disabled !== true}
          onClick={action.onPress}
          colors={{ contentColor: theme.text }}
          modifiers={[testID(action.testID)]}
        >
          <MaterialIcon
            source={materialSymbolSource(action.icon.android)}
            contentDescription={action.accessibilityLabel}
            size={24}
          />
        </IconButton>
      ))}
    </>
  )
}

export function AndroidHeaderMenu({ menu }: { menu: HeaderMenu }) {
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
        <IconButton
          onClick={() => setExpanded(true)}
          colors={{ contentColor: theme.text }}
          modifiers={[testID(menu.testID)]}
        >
          <MaterialIcon
            source={materialSymbolSource((menu.icon ?? overflowIcon).android)}
            contentDescription={menu.accessibilityLabel}
            size={24}
          />
        </IconButton>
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
