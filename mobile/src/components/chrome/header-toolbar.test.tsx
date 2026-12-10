import { fireEvent, render, within } from "@testing-library/react-native"

import { renderHeaderSide } from "@/test-support/header-actions"
import { usePlatform } from "@/test-support/platform"
import { stackToolbarMock } from "@/test-support/stack-toolbar"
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
})
