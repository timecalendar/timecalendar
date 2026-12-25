import { fireEvent, render } from "@testing-library/react-native"
import type { ComponentProps } from "react"

import { usePlatform } from "@/test-support/platform"
import { Colors } from "@/theme"
import { composite } from "@/theme/contrast"

import { NativeListRadioDialog } from "./native-list-radio-dialog"

let mockScheme: "light" | "dark" = "light"
jest.mock("@/hooks/use-color-scheme", () => ({
  useColorScheme: () => mockScheme,
}))

let mockFontScale = 1
jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({
  __esModule: true,
  default: () => ({
    width: 360,
    height: 640,
    scale: 3,
    fontScale: mockFontScale,
  }),
}))

afterEach(() => {
  mockScheme = "light"
  mockFontScale = 1
})

const select = jest.fn()
const dismiss = jest.fn()

beforeEach(() => jest.clearAllMocks())

const dialog = (
  props: Partial<ComponentProps<typeof NativeListRadioDialog<"a" | "b">>> = {},
) => (
  <NativeListRadioDialog
    visible
    title="Title"
    cancelLabel="Cancel"
    value="b"
    options={[
      { label: "A", value: "a" },
      { label: "B", value: "b" },
    ]}
    testID="dialog"
    onSelect={select}
    onDismiss={dismiss}
    {...props}
  />
)

describe("NativeListRadioDialog on android", () => {
  usePlatform("android")

  it("reads a title, then one radio button of 48 dp for each answer", async () => {
    const view = await render(dialog())
    expect(view.getByRole("header", { name: "Title" })).toBeOnTheScreen()
    const answers = view.getAllByRole("radio")
    expect(answers.map((answer) => answer.props.testID)).toEqual([
      "dialog-a",
      "dialog-b",
    ])
    expect(
      answers.map((answer) => answer.props.accessibilityState.selected),
    ).toEqual([false, true])
    for (const answer of answers) {
      const { top, bottom } = answer.props.padding
      // 24 dp of circle between the paddings, at every size of the text.
      expect(top + 24 + bottom).toBeGreaterThanOrEqual(48)
    }
  })

  it("selects with one tap, and closes without a choice on Cancel", async () => {
    const view = await render(dialog())
    expect(view.queryByTestId("dialog-confirm")).toBeNull()
    await fireEvent.press(view.getByTestId("dialog-a"))
    expect(select).toHaveBeenCalledWith("a")
    await fireEvent.press(view.getByTestId("dialog-cancel"))
    expect(dismiss).toHaveBeenCalledTimes(1)
  })

  it("closes without a choice on the back button, even after a tap", async () => {
    const view = await render(dialog({ confirmLabel: "OK" }))
    await fireEvent.press(view.getByTestId("dialog-a"))
    await fireEvent(view.getByTestId("dialog"), "dismissRequest")
    expect(dismiss).toHaveBeenCalledTimes(1)
    expect(select).not.toHaveBeenCalled()
  })

  it("moves the tint with the selection, and commits on confirm", async () => {
    const view = await render(dialog({ confirmLabel: "OK" }))
    const tinted = () =>
      view
        .getAllByRole("radio")
        .filter((answer) => answer.props.background !== undefined)
        .map((answer) => answer.props.testID)
    expect(tinted()).toEqual(["dialog-b"])
    await fireEvent.press(view.getByTestId("dialog-a"))
    expect(tinted()).toEqual(["dialog-a"])
    expect(select).not.toHaveBeenCalled()
    await fireEvent.press(view.getByTestId("dialog-confirm"))
    expect(select).toHaveBeenCalledWith("a")
  })

  it.each([
    ["light", undefined, Colors.light.background],
    ["light", "OK", Colors.light.background],
    ["dark", undefined, Colors.dark.backgroundElement],
    ["dark", "OK", Colors.dark.backgroundElement],
  ] as const)(
    "draws the same tint and a grey Cancel in %s, confirm label %s",
    async (scheme, confirmLabel, ground) => {
      mockScheme = scheme
      const view = await render(dialog({ confirmLabel }))
      expect(
        view.getByTestId("compose-host").props.colorOverrides,
      ).toMatchObject({
        surfaceContainerHigh: ground,
        primary: Colors[scheme].actionText,
      })
      expect(view.getByTestId("dialog-b").props.background).toBe(
        composite(Colors[scheme].primarySoft, ground),
      )
      expect(view.getByTestId("dialog-cancel").props.colors).toEqual({
        contentColor: Colors[scheme].textSecondary,
      })
      expect(view.getByText("B").props.color).toBe(Colors[scheme].text)
    },
  )

  it("aligns the circle with the first line of a long answer", async () => {
    const view = await render(dialog())
    expect(view.getByTestId("dialog-a").props.verticalAlignment).toBe("top")
  })

  it("scrolls the answers alone, so that the buttons stay in view", async () => {
    const view = await render(dialog({ confirmLabel: "OK" }))
    const answers = view.getByTestId("dialog-options")
    expect(answers.props.modifierTypes).toEqual(
      expect.arrayContaining(["verticalScroll", "selectableGroup"]),
    )
    expect(answers).toContainElement(view.getByTestId("dialog-b"))
    expect(answers).not.toContainElement(view.getByTestId("dialog-cancel"))
    expect(answers).not.toContainElement(view.getByTestId("dialog-confirm"))
  })

  it("renders nothing while hidden", async () => {
    const view = await render(dialog({ visible: false }))
    expect(view.queryByTestId("compose-host")).toBeNull()
  })

  it.each([
    [1, 24],
    [2, 12],
  ])(
    "leaves the margin of the text scale %s beside it",
    async (scale, margin) => {
      mockFontScale = scale
      const view = await render(dialog())
      expect(view.getByTestId("dialog").props.padding).toMatchObject({
        start: margin,
        end: margin,
      })
    },
  )
})

describe("NativeListRadioDialog on ios", () => {
  usePlatform("ios")

  it("draws nothing", async () => {
    const view = await render(dialog())
    expect(view.toJSON()).toBeNull()
  })
})
