import { fireEvent, render, within } from "@testing-library/react-native"
import { NavigationContext } from "expo-router/build/react-navigation/core/NavigationContext.js"
import {
  Children,
  isValidElement,
  type ReactElement,
  type ReactNode,
} from "react"

import { renderHeaderSide } from "@/test-support/header-actions"
import { usePlatform } from "@/test-support/platform"
import { mockStack, stackToolbarMock } from "@/test-support/stack-toolbar"
import { Colors } from "@/theme"

import { type HeaderMenu, HeaderToolbar } from "./header-toolbar"

jest.mock("expo-router", () => ({
  Stack: jest.requireActual("@/test-support/stack-toolbar").mockStack,
}))

afterEach(() => stackToolbarMock.reset())

const edit = jest.fn()
const hide = jest.fn()
const remove = jest.fn()

const menu: HeaderMenu = {
  accessibilityLabel: "More",
  testID: "more",
  sections: [
    {
      id: "main",
      actions: [
        {
          id: "hide",
          label: "Hide",
          icon: { ios: "eye.slash", android: "visibility_off" },
          onPress: hide,
        },
      ],
    },
    {
      id: "danger",
      actions: [
        { id: "delete", label: "Delete", destructive: true, onPress: remove },
      ],
    },
  ],
}

const actions = [
  {
    icon: { ios: "pencil", android: "event_note" },
    accessibilityLabel: "Edit",
    onPress: edit,
    testID: "edit",
  },
] as const

beforeEach(() => jest.clearAllMocks())

describe("HeaderToolbar on ios", () => {
  usePlatform("ios")

  it("declares icon buttons and the overflow menu in the right toolbar", async () => {
    const view = await render(<HeaderToolbar actions={actions} menu={menu} />)
    const toolbar = within(view.getByTestId("toolbar-right"))
    await fireEvent.press(toolbar.getByRole("button", { name: "Edit" }))
    expect(edit).toHaveBeenCalledTimes(1)
    const overflow = toolbar.getByTestId("toolbar-menu")
    expect(overflow.props.icon).toBe("ellipsis")
    expect(overflow.props.accessibilityLabel).toBe("More")
    expect(toolbar.getAllByTestId("toolbar-menu-inline")).toHaveLength(2)
  })

  it("marks destructive actions and presses them", async () => {
    const view = await render(<HeaderToolbar menu={menu} />)
    const destroy = view.getByRole("menuitem", { name: "Delete" })
    expect(destroy.props.destructive).toBe(true)
    await fireEvent.press(destroy)
    expect(remove).toHaveBeenCalledTimes(1)
  })

  it("lists a single section without an inline group", async () => {
    const view = await render(
      <HeaderToolbar menu={{ ...menu, sections: [menu.sections[0]!] }} />,
    )
    expect(view.queryByTestId("toolbar-menu-inline")).toBeNull()
    expect(view.getByRole("menuitem", { name: "Hide" }).props.icon).toBe(
      "eye.slash",
    )
  })
})

// The direct children expo-router would read off an element, by type.
function directChildren(element: ReactElement) {
  const { children } = element.props as { children?: ReactNode }
  return Children.toArray(children).filter(isValidElement)
}

describe("HeaderToolbar on ios: expo-router element contract", () => {
  usePlatform("ios")

  const toolbarTypes: unknown[] = [
    mockStack.Toolbar.Button,
    mockStack.Toolbar.Menu,
    mockStack.Toolbar.View,
  ]
  const menuTypes: unknown[] = [
    mockStack.Toolbar.MenuAction,
    mockStack.Toolbar.Menu,
  ]

  // Every direct child must be an expo-router item: a wrapper component or a
  // <Fragment> would be silently dropped by the native bar on a real iPhone.
  function expectOnlyExpoRouterChildren(element: ReactElement) {
    const { children } = element.props as { children?: ReactNode }
    const all = Children.toArray(children)
    expect(all.every((child) => isValidElement(child))).toBe(true)
    for (const child of directChildren(element)) {
      expect(menuTypes).toContain(child.type)
      if (child.type === mockStack.Toolbar.Menu) {
        expectOnlyExpoRouterChildren(child)
      }
    }
  }

  it("hands <Stack.Toolbar> and grouped <Stack.Toolbar.Menu> only expo-router elements", () => {
    const toolbar = HeaderToolbar({ actions, menu }) as ReactElement
    expect(toolbar.type).toBe(mockStack.Toolbar)
    const items = directChildren(toolbar)
    expect(items.map((item) => toolbarTypes.includes(item.type))).toEqual([
      true,
      true,
    ])
    const overflow = items[1]!
    expect(overflow.type).toBe(mockStack.Toolbar.Menu)
    expectOnlyExpoRouterChildren(overflow)
    const groups = directChildren(overflow)
    expect(groups.map((group) => group.type)).toEqual([
      mockStack.Toolbar.Menu,
      mockStack.Toolbar.Menu,
    ])
    expect(
      groups.flatMap((group) =>
        directChildren(group).map((action) => action.type),
      ),
    ).toEqual([mockStack.Toolbar.MenuAction, mockStack.Toolbar.MenuAction])
  })

  it("hands a single-section menu its MenuActions directly, unwrapped", () => {
    const single: HeaderMenu = {
      ...menu,
      sections: [
        {
          id: "only",
          actions: [
            { id: "share", label: "Share", onPress: jest.fn() },
            { id: "hide", label: "Hide", onPress: hide },
            {
              id: "delete",
              label: "Delete",
              destructive: true,
              onPress: remove,
            },
          ],
        },
      ],
    }
    const toolbar = HeaderToolbar({ menu: single }) as ReactElement
    const [overflow] = directChildren(toolbar)
    expect(overflow?.type).toBe(mockStack.Toolbar.Menu)
    expectOnlyExpoRouterChildren(overflow!)
    expect(directChildren(overflow!).map((action) => action.type)).toEqual([
      mockStack.Toolbar.MenuAction,
      mockStack.Toolbar.MenuAction,
      mockStack.Toolbar.MenuAction,
    ])
  })

  it("renders every MenuAction of a grouped menu through the strict mock", async () => {
    const view = await render(<HeaderToolbar menu={menu} />)
    expect(view.getAllByRole("menuitem")).toHaveLength(2)
    expect(view.getByRole("menuitem", { name: "Hide" })).toBeOnTheScreen()
    expect(view.getByRole("menuitem", { name: "Delete" })).toBeOnTheScreen()
  })

  it("renders every MenuAction of a single-section menu through the strict mock", async () => {
    const view = await render(
      <HeaderToolbar
        menu={{
          ...menu,
          sections: [
            {
              id: "all",
              actions: [
                ...menu.sections[0]!.actions,
                ...menu.sections[1]!.actions,
              ],
            },
          ],
        }}
      />,
    )
    expect(view.queryByTestId("toolbar-menu-inline")).toBeNull()
    expect(view.getAllByRole("menuitem")).toHaveLength(2)
    expect(view.getByRole("menuitem", { name: "Delete" })).toBeOnTheScreen()
  })
})

describe("HeaderToolbar on android", () => {
  usePlatform("android")

  it("puts the Compose actions and menu in headerRight, not Stack.Toolbar", async () => {
    const view = await render(<HeaderToolbar actions={actions} menu={menu} />)
    expect(view.queryByTestId("toolbar-right")).toBeNull()
    const bar = await renderHeaderSide(stackToolbarMock.screenOptions, "right")
    await fireEvent.press(bar.getByTestId("edit"))
    expect(edit).toHaveBeenCalledTimes(1)
    expect(bar.queryByTestId("more-delete")).toBeNull()

    await fireEvent.press(bar.getByTestId("more"))
    expect(bar.getAllByTestId("compose-divider")).toHaveLength(1)
    expect(bar.getByTestId("more-delete").props.elementColors).toEqual({
      textColor: Colors.light.destructive,
      leadingIconColor: Colors.light.destructive,
    })
    await fireEvent.press(bar.getByTestId("more-delete"))
    expect(remove).toHaveBeenCalledTimes(1)
    expect(bar.queryByTestId("more-delete")).toBeNull()
  })

  it("puts the symbols on the margin of the page, in targets of 48 dp", async () => {
    await render(<HeaderToolbar actions={actions} menu={menu} />)
    const bar = await renderHeaderSide(stackToolbarMock.screenOptions, "right")
    for (const id of ["edit", "more"]) {
      const button = bar.getByTestId(id)
      expect(button.props.size).toEqual({ width: 48, height: 48 })
      expect(within(button).getByTestId("compose-icon").props.offset).toEqual({
        x: 12,
        y: 0,
      })
    }
  })

  it("keeps the symbols in place beside the native search icon", async () => {
    await render(<HeaderToolbar besideSearch actions={actions} menu={menu} />)
    const bar = await renderHeaderSide(stackToolbarMock.screenOptions, "right")
    for (const id of ["edit", "more"]) {
      const symbol = within(bar.getByTestId(id)).getByTestId("compose-icon")
      expect(symbol.props.offset).toBeUndefined()
    }
  })
})

describe("HeaderToolbar on android: unmount cleanup", () => {
  usePlatform("android")

  type Navigation = NonNullable<
    Parameters<typeof NavigationContext.Provider>[0]["value"]
  >

  // One navigation object per screen, as React Navigation hands out.
  const navigations = new WeakMap<jest.Mock, Navigation>()
  function withNavigation(setOptions: jest.Mock, children: ReactNode) {
    const navigation =
      navigations.get(setOptions) ?? ({ setOptions } as unknown as Navigation)
    navigations.set(setOptions, navigation)
    return (
      <NavigationContext.Provider value={navigation}>
        {children}
      </NavigationContext.Provider>
    )
  }

  // expo-router's <Stack.Screen> never undoes its setOptions: a screen that
  // conditionally unmounts its toolbar would keep the stale `•••` menu.
  it("clears headerRight when the toolbar unmounts", async () => {
    const setOptions = jest.fn()
    const view = await render(
      withNavigation(
        setOptions,
        <HeaderToolbar actions={actions} menu={menu} />,
      ),
    )
    expect(stackToolbarMock.screenOptions.headerRight).toBeInstanceOf(Function)
    expect(setOptions).not.toHaveBeenCalled()

    await view.rerender(withNavigation(setOptions, null))
    expect(setOptions).toHaveBeenCalledTimes(1)
    expect(setOptions).toHaveBeenCalledWith({ headerRight: undefined })
  })

  it("keeps headerRight while the toolbar re-renders", async () => {
    const setOptions = jest.fn()
    const view = await render(
      withNavigation(setOptions, <HeaderToolbar menu={menu} />),
    )
    await view.rerender(
      withNavigation(
        setOptions,
        <HeaderToolbar actions={actions} menu={menu} />,
      ),
    )
    expect(setOptions).not.toHaveBeenCalled()
  })

  it("declares no headerRight for an empty toolbar", async () => {
    await render(<HeaderToolbar />)
    expect("headerRight" in stackToolbarMock.screenOptions).toBe(true)
    expect(stackToolbarMock.screenOptions.headerRight).toBeUndefined()
  })

  it("is a no-op outside a navigator", async () => {
    const view = await render(<HeaderToolbar menu={menu} />)
    await view.unmount()
    expect(stackToolbarMock.screenOptions.headerRight).toBeInstanceOf(Function)
  })
})
