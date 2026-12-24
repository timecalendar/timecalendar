import { act, fireEvent, render, screen } from "@testing-library/react-native"
import { Text } from "react-native"

import { setDataRemoval } from "@/config/data-removal"
import {
  eraseEverything,
  mustEraseAtStart,
} from "@/features/account/data/leaving"

import { DataRemovalGate } from "./data-removal-gate"

jest.mock("@/features/account/data/leaving", () => ({
  eraseEverything: jest.fn(() => Promise.resolve()),
  hasCopiesLeft: () => false,
  mustEraseAtStart: jest.fn(() => false),
}))

const show = () =>
  render(
    <DataRemovalGate>
      <Text>The app</Text>
    </DataRemovalGate>,
  )

beforeEach(() => {
  jest.clearAllMocks()
  jest.mocked(mustEraseAtStart).mockReturnValue(false)
})
afterEach(() => act(() => setDataRemoval("none")))

it("shows the app, and takes it away while the data goes", async () => {
  await show()
  expect(screen.getByText("The app")).toBeOnTheScreen()
  await act(() => setDataRemoval("running"))
  expect(screen.queryByText("The app")).toBeNull()
  expect(
    screen.getByText("Removing the data from this phone…"),
  ).toBeOnTheScreen()
  expect(eraseEverything).not.toHaveBeenCalled()
})

it("ends at the start a removal that was cut, and never shows the app", async () => {
  jest.mocked(mustEraseAtStart).mockReturnValue(true)
  await show()
  expect(eraseEverything).toHaveBeenCalledTimes(1)
  expect(screen.queryByText("The app")).toBeNull()
})

it("says that a removal failed, and tries again", async () => {
  await show()
  await act(() => setDataRemoval("failed"))
  expect(screen.getByText("The removal is not finished")).toBeOnTheScreen()
  await fireEvent.press(screen.getByRole("button", { name: "Try again" }))
  expect(eraseEverything).toHaveBeenCalledTimes(1)
})
