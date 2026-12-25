import { fireEvent, render, within } from "@testing-library/react-native"

import { renderHeaderSide } from "@/test-support/header-actions"
import { usePlatform } from "@/test-support/platform"
import { stackToolbarMock } from "@/test-support/stack-toolbar"
import { Colors } from "@/theme"

import { SheetHeader, type SheetHeaderProps } from "./sheet-header"

jest.mock("expo-router", () => ({
  Stack: jest.requireActual("@/test-support/stack-toolbar").mockStack,
}))

afterEach(() => stackToolbarMock.reset())

const cancel = jest.fn()
const save = jest.fn()

function header(overrides: Partial<SheetHeaderProps> = {}) {
  return (
    <SheetHeader
      testID="editor"
      cancel={{ label: "Cancel", onPress: cancel }}
      save={{ label: "Save", onPress: save }}
      {...overrides}
    />
  )
}

beforeEach(() => jest.clearAllMocks())

describe("SheetHeader on ios", () => {
  usePlatform("ios")

  it("puts an xmark Cancel left and a prominent brand checkmark Save right", async () => {
    const view = await render(header())
    const left = within(view.getByTestId("toolbar-left"))
    await fireEvent.press(left.getByRole("button", { name: "Cancel" }))
    expect(cancel).toHaveBeenCalledTimes(1)
    const saveButton = within(view.getByTestId("toolbar-right")).getByTestId(
      "toolbar-button-checkmark",
    )
    expect(saveButton.props.variant).toBe("prominent")
    expect(saveButton.props.tintColor).toBe(Colors.light.primaryStrong)
    await fireEvent.press(saveButton)
    expect(save).toHaveBeenCalledTimes(1)
    expect(stackToolbarMock.screenOptions.gestureEnabled).toBe(true)
  })

  it("swaps Save for a spinner while loading and blocks the dismiss gesture", async () => {
    const view = await render(header({ loading: true, dismissDisabled: true }))
    expect(view.queryByTestId("toolbar-button-checkmark")).toBeNull()
    expect(view.getByTestId("toolbar-view")).toBeOnTheScreen()
    expect(stackToolbarMock.screenOptions.gestureEnabled).toBe(false)
  })

  it("disables Save and omits the right toolbar without Save or menu", async () => {
    const view = await render(
      header({ save: { label: "Save", onPress: save, disabled: true } }),
    )
    expect(view.getByTestId("toolbar-button-checkmark")).toBeDisabled()
    await view.rerender(header({ save: undefined }))
    expect(view.queryByTestId("toolbar-right")).toBeNull()
  })

  it("puts every overflow MenuAction beside Save, through expo-router's strict child filtering", async () => {
    const share = jest.fn()
    const view = await render(
      header({
        menu: {
          accessibilityLabel: "More",
          testID: "more",
          sections: [
            {
              id: "main",
              actions: [{ id: "share", label: "Share", onPress: share }],
            },
            {
              id: "danger",
              actions: [
                {
                  id: "delete",
                  label: "Delete",
                  destructive: true,
                  onPress: jest.fn(),
                },
              ],
            },
          ],
        },
      }),
    )
    const right = within(view.getByTestId("toolbar-right"))
    expect(right.getByTestId("toolbar-menu").props.accessibilityLabel).toBe(
      "More",
    )
    expect(right.getAllByTestId("toolbar-menu-inline")).toHaveLength(2)
    expect(right.getByTestId("toolbar-button-checkmark")).toBeOnTheScreen()
    await fireEvent.press(right.getByRole("menuitem", { name: "Share" }))
    expect(share).toHaveBeenCalledTimes(1)
    expect(
      right.getByRole("menuitem", { name: "Delete" }).props.destructive,
    ).toBe(true)
  })
})

describe("SheetHeader on android", () => {
  usePlatform("android")

  it("draws a close IconButton left and a filled brand Save right", async () => {
    await render(header())
    expect(stackToolbarMock.screenOptions.headerBackVisible).toBe(false)
    const left = await renderHeaderSide(stackToolbarMock.screenOptions, "left")
    await fireEvent.press(left.getByTestId("editor-cancel"))
    expect(cancel).toHaveBeenCalledTimes(1)
    const symbol = left.getByTestId("compose-icon")
    expect(symbol.props.accessibilityLabel).toBe("Cancel")
    expect(symbol.props.offset).toBeUndefined()

    const right = await renderHeaderSide(
      stackToolbarMock.screenOptions,
      "right",
    )
    const saveButton = right.getByTestId("editor-save")
    expect(saveButton.props.colors).toEqual({
      containerColor: Colors.light.primaryStrong,
      contentColor: Colors.light.onPrimary,
    })
    await fireEvent.press(saveButton)
    expect(save).toHaveBeenCalledTimes(1)
  })

  it("shows a progress indicator while saving", async () => {
    await render(header({ loading: true }))
    const right = await renderHeaderSide(
      stackToolbarMock.screenOptions,
      "right",
    )
    expect(right.queryByTestId("editor-save")).toBeNull()
    expect(right.getByTestId("editor-save-progress")).toBeOnTheScreen()
  })

  it("adds the overflow menu beside Save", async () => {
    const remove = jest.fn()
    await render(
      header({
        menu: {
          accessibilityLabel: "More",
          testID: "more",
          sections: [
            {
              id: "danger",
              actions: [
                {
                  id: "delete",
                  label: "Delete",
                  destructive: true,
                  onPress: remove,
                },
              ],
            },
          ],
        },
      }),
    )
    const right = await renderHeaderSide(
      stackToolbarMock.screenOptions,
      "right",
    )
    await fireEvent.press(right.getByTestId("more"))
    await fireEvent.press(right.getByTestId("more-delete"))
    expect(remove).toHaveBeenCalledTimes(1)
  })
})
