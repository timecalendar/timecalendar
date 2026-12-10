import { fireEvent, render } from "@testing-library/react-native"
import * as Haptics from "expo-haptics"
import type { ReactNode } from "react"
import { GestureHandlerRootView } from "react-native-gesture-handler"

import { ListRow } from "@/design/list/list-row"

import { SwipeableRow, type SwipeAction } from "./swipeable-row"

jest.mock("expo-router", () => ({ router: { push: jest.fn() } }))
jest.mock("expo-haptics", () => ({
  impactAsync: jest.fn(() => Promise.resolve()),
  ImpactFeedbackStyle: { Light: "light", Medium: "medium" },
}))

const hide = jest.fn()
const remove = jest.fn()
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

beforeEach(() => jest.clearAllMocks())

function wrapper({ children }: { children: ReactNode }) {
  return <GestureHandlerRootView>{children}</GestureHandlerRootView>
}

function row() {
  return (
    <SwipeableRow testID="swipe" trailingActions={actions}>
      <ListRow label="Maths" onPress={jest.fn()} testID="row" />
    </SwipeableRow>
  )
}

it("exposes every swipe action on the row for assistive tech", async () => {
  const view = await render(row(), { wrapper })
  const target = view.getByRole("button", { name: "Maths" })
  expect(target.props.accessibilityActions).toEqual([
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
  await fireEvent.press(
    view.getByTestId("swipe-hide", { includeHiddenElements: true }),
  )
  expect(hide).toHaveBeenCalledTimes(1)
  expect(swipeableMethodsMock.close).toHaveBeenCalled()
})
