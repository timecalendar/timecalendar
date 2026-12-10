import { fireEvent } from "@testing-library/react-native"

import { renderStory } from "@/test-support/gallery"

import * as fixture from "./swipeable-row.gallery"

jest.mock("expo-router", () => ({ router: { push: jest.fn() } }))

it("runs a revealed action and the same action from assistive tech", async () => {
  const view = await renderStory(fixture.Trailing)
  await fireEvent.press(
    view.getByTestId("gallery-swipeable-row-0-hide", {
      includeHiddenElements: true,
    }),
  )
  expect(view.getByTestId("gallery-swipeable-row-last")).toHaveTextContent(
    "Mathematics: hidden",
  )
  await fireEvent(
    view.getByRole("button", { name: "Physics" }),
    "accessibilityAction",
    { nativeEvent: { actionName: "pin" } },
  )
  expect(view.getByTestId("gallery-swipeable-row-last")).toHaveTextContent(
    "Physics: pinned",
  )
})

it("renders the long-string row", async () => {
  const view = await renderStory(fixture.LongStrings)
  expect(view.getByTestId("gallery-swipeable-row-0-row")).toBeOnTheScreen()
})
