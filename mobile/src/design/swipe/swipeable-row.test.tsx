import { fireEvent, render, within } from "@testing-library/react-native"
import * as Haptics from "expo-haptics"
import type { ReactNode } from "react"
import { StyleSheet } from "react-native"
import { GestureHandlerRootView } from "react-native-gesture-handler"

import { PageSurfaceContext } from "@/components/chrome"
import { groupedShape } from "@/design/list/grouped-shape"
import { ListRow } from "@/design/list/list-row"
import { ListSection } from "@/design/list/list-section"
import { usePlatform } from "@/test-support/platform"
import { Colors, Spacing } from "@/theme"

import { SwipeableRow, type SwipeAction } from "./swipeable-row"

jest.mock("expo-router", () => ({ router: { push: jest.fn() } }))
jest.mock("expo-haptics", () => ({
  impactAsync: jest.fn(() => Promise.resolve()),
  ImpactFeedbackStyle: { Light: "light", Medium: "medium" },
}))

const hide = jest.fn()
const remove = jest.fn()
const pin = jest.fn()
const actions: SwipeAction[] = [
  {
    id: "hide",
    label: "Hide",
    icon: { ios: "eye.slash", android: "event_busy" },
    tone: "neutral",
    onPress: hide,
  },
  {
    id: "delete",
    label: "Delete",
    icon: { ios: "trash", android: "event_busy" },
    tone: "destructive",
    onPress: remove,
  },
]
const leadingActions: SwipeAction[] = [
  {
    id: "pin",
    label: "Pin",
    icon: { ios: "pin", android: "today" },
    tone: "brand",
    onPress: pin,
  },
]

const flat = (node: { props: { style?: unknown } }) =>
  StyleSheet.flatten(node.props.style as never) as Record<string, unknown>

const hidden = { includeHiddenElements: true }

beforeEach(() => jest.clearAllMocks())

function wrapper({ children }: { children: ReactNode }) {
  return <GestureHandlerRootView>{children}</GestureHandlerRootView>
}

function row() {
  return (
    <SwipeableRow
      testID="swipe"
      leadingActions={leadingActions}
      trailingActions={actions}
    >
      <ListRow label="Maths" onPress={jest.fn()} testID="row" />
    </SwipeableRow>
  )
}

it("exposes every swipe action on the row for assistive tech", async () => {
  const view = await render(row(), { wrapper })
  const target = view.getByRole("button", { name: "Maths" })
  expect(target.props.accessibilityActions).toEqual([
    { name: "pin", label: "Pin" },
    { name: "hide", label: "Hide" },
    { name: "delete", label: "Delete" },
  ])
  await fireEvent(target, "accessibilityAction", {
    nativeEvent: { actionName: "delete" },
  })
  expect(remove).toHaveBeenCalledTimes(1)
  expect(hide).not.toHaveBeenCalled()
})

it("leaves a row outside a SwipeableRow without custom actions", async () => {
  const view = await render(
    <ListRow label="Plain" onPress={jest.fn()} testID="plain" />,
  )
  expect(
    view.getByRole("button", { name: "Plain" }).props.accessibilityActions,
  ).toBeUndefined()
})

it("plays a light haptic as the row opens", async () => {
  const view = await render(row(), { wrapper })
  await fireEvent(view.getByTestId("swipe"), "swipeableWillOpen", "left")
  expect(Haptics.impactAsync).toHaveBeenCalledWith("light")
})

it("runs a revealed action and closes the row", async () => {
  const { swipeableMethodsMock } = jest.requireMock<{
    swipeableMethodsMock: { close: jest.Mock }
  }>("react-native-gesture-handler/ReanimatedSwipeable")
  const view = await render(row(), { wrapper })
  await fireEvent.press(view.getByTestId("swipe-hide", hidden))
  expect(hide).toHaveBeenCalledTimes(1)
  expect(swipeableMethodsMock.close).toHaveBeenCalled()
})

describe("Style A flush rounded actions on iOS", () => {
  usePlatform("ios")

  it("masks actions behind a full-width grouped canvas backing and hides them at rest", async () => {
    const view = await render(
      <PageSurfaceContext.Provider value="grouped">
        {row()}
      </PageSurfaceContext.Provider>,
      { wrapper },
    )
    expect(flat(view.getByTestId("swipe-content"))).toMatchObject({
      width: "100%",
      backgroundColor: Colors.light.backgroundGrouped,
    })

    const trailing = flat(view.getByTestId("swipe-trailing-actions", hidden))
    expect(trailing).toMatchObject({
      flexDirection: "row",
      alignSelf: "stretch",
      overflow: "hidden",
      marginStart: Spacing.two,
      opacity: 0,
      ...groupedShape("single"),
    })

    const leading = flat(view.getByTestId("swipe-leading-actions", hidden))
    expect(leading).toMatchObject({
      flexDirection: "row",
      alignSelf: "stretch",
      overflow: "hidden",
      marginEnd: Spacing.two,
      opacity: 0,
      ...groupedShape("single"),
    })
  })

  it("matches each grouped row's corner rhythm inside a ListSection", async () => {
    const view = await render(
      <ListSection>
        <SwipeableRow testID="first" trailingActions={actions}>
          <ListRow label="First" onPress={jest.fn()} testID="first-row" />
        </SwipeableRow>
        <SwipeableRow testID="middle" trailingActions={actions}>
          <ListRow label="Middle" onPress={jest.fn()} testID="middle-row" />
        </SwipeableRow>
        <SwipeableRow testID="last" trailingActions={actions}>
          <ListRow label="Last" onPress={jest.fn()} testID="last-row" />
        </SwipeableRow>
      </ListSection>,
      { wrapper },
    )
    expect(
      flat(view.getByTestId("first-trailing-actions", hidden)),
    ).toMatchObject(groupedShape("first"))
    expect(
      flat(view.getByTestId("middle-trailing-actions", hidden)),
    ).toMatchObject(groupedShape("middle"))
    expect(
      flat(view.getByTestId("last-trailing-actions", hidden)),
    ).toMatchObject(groupedShape("last"))
  })

  it("paints each tone with solid accessible fills and compact single-line labels", async () => {
    const view = await render(row(), { wrapper })
    const pinButton = view.getByTestId("swipe-pin", hidden)
    const hideButton = view.getByTestId("swipe-hide", hidden)
    const deleteButton = view.getByTestId("swipe-delete", hidden)

    expect(flat(pinButton)).toMatchObject({
      alignSelf: "stretch",
      backgroundColor: Colors.light.primaryStrong,
    })
    expect(flat(hideButton)).toMatchObject({
      alignSelf: "stretch",
      backgroundColor: Colors.light.backgroundSelected,
    })
    expect(flat(deleteButton)).toMatchObject({
      alignSelf: "stretch",
      backgroundColor: Colors.light.destructiveStrong,
    })

    const deleteLabel = within(deleteButton).getByText("Delete", hidden)
    expect(deleteLabel.props.numberOfLines).toBe(1)
    expect(deleteLabel.props.adjustsFontSizeToFit).toBe(true)
    expect(flat(deleteLabel).color).toBe(Colors.light.onDestructive)

    const pinLabel = within(pinButton).getByText("Pin", hidden)
    expect(flat(pinLabel).color).toBe(Colors.light.onPrimary)

    const hideLabel = within(hideButton).getByText("Hide", hidden)
    expect(flat(hideLabel).color).toBe(Colors.light.text)
  })
})
