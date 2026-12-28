import { fireEvent, render, renderHook } from "@testing-library/react-native"

import { renderStory } from "@/test-support/gallery"
import { usePlatform } from "@/test-support/platform"
import { Colors } from "@/theme"

import { IosMenuRow, useIosMenuRowIndent } from "./ios-menu-row"
import * as fixture from "./ios-menu-row.gallery"

let mockFontScale = 1
let mockWidth = 390
jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({
  __esModule: true,
  default: () => ({
    width: mockWidth,
    height: 844,
    scale: 3,
    fontScale: mockFontScale,
  }),
}))
afterEach(() => {
  mockFontScale = 1
  mockWidth = 390
})

type Choice = "never" | "day" | "week"
const pick = jest.fn<void, [Choice]>()
beforeEach(() => pick.mockClear())

const row = (openKey?: string) => (
  <IosMenuRow<Choice>
    key={openKey}
    icon="repeat"
    label="Repeat"
    valueLabel="Every Thursday"
    value="week"
    groups={[
      [{ value: "never", label: "Never" }],
      [
        { value: "day", label: "Every day" },
        { value: "week", label: "Every week", subtitle: "Thursday" },
      ],
    ]}
    onPick={pick}
    testID="menu"
  />
)

describe("a row with a menu on iPhone", () => {
  usePlatform("ios")

  it("is one button that says its name and what is picked", async () => {
    const view = await render(row())
    const button = view.getByRole("button", { name: "Repeat" })
    expect(button).toHaveAccessibilityValue({ text: "Every Thursday" })
    expect(view.getByText("Every Thursday").props.foreground).toBe(
      Colors.light.textSecondary,
    )
    expect(view.queryByText("Every day")).toBeNull()
  })

  it("opens its groups, with a mark on the picked one and its second line", async () => {
    const view = await render(row())
    await fireEvent.press(view.getByTestId("menu"))
    expect(view.getAllByTestId("swiftui-divider")).toHaveLength(1)
    const isMarked = (value: Choice) =>
      view.getByTestId(`menu-${value}`).props.accessibilityState.checked
    expect([isMarked("never"), isMarked("day"), isMarked("week")]).toEqual([
      false,
      false,
      true,
    ])
    expect(view.getByTestId("menu-week")).toHaveTextContent(
      "Every weekThursday",
    )
    expect(view.getByTestId("menu-day")).toHaveTextContent("Every day")
  })

  it.each(["never", "week"] as const)(
    "gives %s once and closes, also when it was picked already",
    async (value) => {
      const view = await render(row())
      await fireEvent.press(view.getByTestId("menu"))
      await fireEvent.press(view.getByTestId(`menu-${value}`))
      expect(pick.mock.calls).toEqual([[value]])
      expect(view.queryByTestId("menu-day")).toBeNull()
    },
  )

  it("closes when it gets another key", async () => {
    const view = await render(row("own"))
    await fireEvent.press(view.getByTestId("menu"))
    await view.rerender(row("own"))
    expect(view.getByTestId("menu-day")).toBeOnTheScreen()
    await view.rerender(row("new"))
    expect(view.queryByTestId("menu-day")).toBeNull()
  })

  // The name is served first: beside it, "Nombre de fois" was drawn "Nomb / re de / fois".
  it.each([
    ["beside", "the standard text", 402, 1],
    ["beside", "the standard text of a small iPhone", 375, 1],
    ["beside", "a larger text", 402, 1.118],
    ["under", "the largest ordinary text", 402, 1.353],
    ["beside", "the largest ordinary text of the widest iPhone", 440, 1.353],
    ["under", "the standard text of the narrowest iPhone", 320, 1],
    ["under", "an accessibility text", 402, 2],
  ])(
    "puts what is picked %s the name with %s",
    async (place, _text, width, scale) => {
      mockWidth = width
      mockFontScale = scale
      const view = await render(row())
      expect(view.getByText("Every Thursday").props.textAlign).toBe(
        place === "under" ? "leading" : "trailing",
      )
    },
  )

  it("keeps its icon until the accessibility sizes", async () => {
    mockFontScale = 1.353
    const view = await render(row())
    expect(view.getByTestId("swiftui-image-repeat")).toBeOnTheScreen()
  })

  // What stands under a row lines up with its name.
  it.each([
    [1, 36],
    [1.3, 43.2],
    [2, 0],
  ])(
    "starts its name at the same place as what follows, at %s",
    async (scale, indent) => {
      mockFontScale = scale
      const { result } = await renderHook(useIosMenuRowIndent)
      expect(result.current).toBeCloseTo(indent)
      const view = await render(row())
      const { queryAllByTestId } = view
      expect(queryAllByTestId("swiftui-image-repeat")).toHaveLength(
        indent > 0 ? 1 : 0,
      )
    },
  )

  it("follows the pick in the gallery", async () => {
    const view = await renderStory(fixture.Default)
    await fireEvent.press(view.getByTestId("gallery-ios-menu-row"))
    await fireEvent.press(view.getByTestId("gallery-ios-menu-row-never"))
    expect(view.getByText("Never")).toBeOnTheScreen()
  })
})
