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

  it("gives the trigger a width only: nothing that stretches it vertically", async () => {
    await render(
      <FullWidthMenuView testID="row-menu" actions={ACTIONS}>
        <Text>Algorithms</Text>
      </FullWidthMenuView>,
    )
    await fireEvent(screen.getByTestId("row-menu-slot"), "layout", {
      nativeEvent: { layout: { x: 0, y: 0, width: 342, height: 64 } },
    })
    // The trigger is the hosted Yoga root: a height, flex or flexGrow there
    // (or on a child) would fill the height SwiftUI offers.
    expect(flat("row-menu-trigger")).toEqual({ width: 342 })
  })

  it("does not re-render its row when the slot re-measures to the same width", async () => {
    let renders = 0
    function Row() {
      renders += 1
      return <Text>Algorithms</Text>
    }
    await render(
      <FullWidthMenuView testID="row-menu" actions={ACTIONS}>
        <Row />
      </FullWidthMenuView>,
    )
    const slot = screen.getByTestId("row-menu-slot")
    const layout = (width: number, height: number) =>
      fireEvent(slot, "layout", {
        nativeEvent: { layout: { x: 0, y: 0, width, height } },
      })
    await layout(342, 64)
    const afterFirstMeasure = renders
    // A list cell lays out again on recycle or a height change: same width.
    await layout(342, 900)
    await layout(342.2, 64)
    expect(flat("row-menu-trigger")).toEqual({ width: 342 })
    expect(renders).toBe(afterFirstMeasure)
  })
})
