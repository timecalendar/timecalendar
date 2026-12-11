import { fireEvent, render, screen } from "@testing-library/react-native"
import { createRef } from "react"
import { StyleSheet, Text } from "react-native"

import type { MenuComponentRef } from "./expo-ui"
import { FullWidthMenuView } from "./full-width-menu-view"

const ACTIONS = [
  { id: "open", title: "Open" },
  { id: "hide", title: "Hide" },
]

function flat(testID: string) {
  return StyleSheet.flatten(screen.getByTestId(testID).props.style)
}

describe("FullWidthMenuView", () => {
  it("lays out its slot with the caller's style and fills it with the menu", async () => {
    await render(
      <FullWidthMenuView
        testID="row-menu"
        actions={ACTIONS}
        style={{ flex: 1 }}
      >
        <Text>Algorithms</Text>
      </FullWidthMenuView>,
    )
    expect(flat("row-menu-slot")).toEqual({ flex: 1 })
    expect(flat("row-menu")).toEqual({ width: "100%" })
  })

  it("gives the trigger the slot's measured width in points", async () => {
    await render(
      <FullWidthMenuView testID="row-menu" actions={ACTIONS}>
        <Text>Algorithms</Text>
      </FullWidthMenuView>,
    )
    // Before the first measure, a percentage of the host's bound.
    expect(flat("row-menu-trigger")).toEqual({ width: "100%" })

    const slot = screen.getByTestId("row-menu-slot")
    await fireEvent(slot, "layout", {
      nativeEvent: { layout: { x: 0, y: 0, width: 342.5, height: 64 } },
    })
    expect(flat("row-menu-trigger")).toEqual({ width: 342.5 })

    // A rotation or a split view re-measures the slot.
    await fireEvent(slot, "layout", {
      nativeEvent: { layout: { x: 0, y: 0, width: 700, height: 64 } },
    })
    expect(flat("row-menu-trigger")).toEqual({ width: 700 })
    expect(screen.getByText("Algorithms")).toBeOnTheScreen()
  })

  it("passes the menu props and ref through to the MenuView", async () => {
    const onPressAction = jest.fn()
    const ref = createRef<MenuComponentRef>()
    await render(
      <FullWidthMenuView
        ref={ref}
        actions={ACTIONS}
        shouldOpenOnLongPress
        onPressAction={onPressAction}
      >
        <Text>Algorithms</Text>
      </FullWidthMenuView>,
    )
    await fireEvent(screen.getByText("Algorithms"), "longPress")
    await fireEvent.press(screen.getByTestId("menu-action-hide"))
    expect(onPressAction).toHaveBeenCalledWith({
      nativeEvent: { event: "hide" },
    })
    expect(ref.current?.show).toEqual(expect.any(Function))
  })
})
