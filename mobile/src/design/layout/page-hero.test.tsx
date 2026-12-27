import { render, screen } from "@testing-library/react-native"

import { readTexts } from "@/test-support/read-texts"

import { PageHero } from "./page-hero"

let mockFontScale = 1
jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({
  __esModule: true,
  default: () => ({
    width: 390,
    height: 844,
    scale: 3,
    fontScale: mockFontScale,
  }),
}))
beforeEach(() => {
  mockFontScale = 1
})

const TEXTS = ["Up to date", "Last synced at 10:42"]
const show = () =>
  render(
    <PageHero
      icon={{ ios: "checkmark.icloud", android: "cloud_done" }}
      tone="positive"
      title="Up to date"
      caption="Last synced at 10:42"
      testID="hero"
    />,
  )

it("says its title as a heading, then its sentence", async () => {
  const view = await show()
  expect(screen.getByRole("header")).toHaveTextContent("Up to date")
  expect(readTexts(view.container)).toEqual(TEXTS)
})

it("gives the room of the symbol to the words with very large text", async () => {
  const usual = await show()
  const blocks = screen.getByTestId("hero").children.length
  await usual.unmount()
  mockFontScale = 3.1
  const view = await show()
  expect(screen.getByTestId("hero").children).toHaveLength(blocks - 1)
  expect(readTexts(view.container)).toEqual(TEXTS)
})
