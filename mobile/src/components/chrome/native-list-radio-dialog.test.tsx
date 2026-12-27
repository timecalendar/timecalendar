import { fireEvent, render } from "@testing-library/react-native"
import type { ComponentProps } from "react"
import { Text } from "react-native"

import { usePlatform } from "@/test-support/platform"
import { pressTogether } from "@/test-support/press-together"
import { Colors } from "@/theme"
import { composite, contrastRatio } from "@/theme/contrast"

import { NativeListRadioDialog } from "./native-list-radio-dialog"

let mockScheme: "light" | "dark" = "light"
jest.mock("@/hooks/use-color-scheme", () => ({
  useColorScheme: () => mockScheme,
}))

let mockFontScale = 1
let mockHeight = 640
let mockWidth = 360
jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({
  __esModule: true,
  default: () => ({
    width: mockWidth,
    height: mockHeight,
    scale: 3,
    fontScale: mockFontScale,
  }),
}))

afterEach(() => {
  mockScheme = "light"
  mockFontScale = 1
  mockHeight = 640
  mockWidth = 360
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

  it.each([
    ["keeps the pick", undefined],
    ["tells the pick", jest.fn()],
  ])(
    "confirms the last tap, also before it is drawn, when it %s",
    async (_, onPick) => {
      const props = { confirmLabel: "OK", ...(onPick && { onPick }) }
      const view = await render(dialog(props))
      const part = (id: string) => view.getByTestId(`dialog-${id}`)
      await pressTogether(part("a"), part("confirm"))
      await pressTogether(part("a"), part("b"), part("confirm"))
      expect(select.mock.calls).toEqual([["a"], ["b"]])
    },
  )

  it("confirms what it shows once a tap was not taken", async () => {
    const props = { confirmLabel: "OK", onPick: jest.fn() }
    const view = await render(dialog(props))
    await fireEvent.press(view.getByTestId("dialog-a"))
    // The question changed at the same moment, and its answer is still "b".
    await view.rerender(dialog({ ...props, notice: "Changed" }))
    await fireEvent.press(view.getByTestId("dialog-confirm"))
    expect(select.mock.calls).toEqual([["b"]])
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
        onSecondaryContainer: Colors[scheme].onPrimarySoft,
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
    expect(answers.props.modifierTypes).toContain("verticalScroll")
    expect(answers).not.toContainElement(view.getByText("Title"))
    expect(answers).toContainElement(view.getByTestId("dialog-b"))
    expect(answers).not.toContainElement(view.getByTestId("dialog-cancel"))
    expect(answers).not.toContainElement(view.getByTestId("dialog-confirm"))
  })

  // With the largest text the last answer in view can be whole, and hide that more follows.
  it("says with a divider that the answers scroll", async () => {
    const view = await render(dialog())
    const resize = async (id: string, height: number) =>
      fireEvent(view.getByTestId(id), "sizeChanged", { width: 300, height })
    const divider = () => view.queryByTestId("dialog-options-scroll")
    expect(divider()).toBeNull()
    await resize("dialog-options", 400)
    await resize("dialog-options-content", 400.4)
    expect(divider()).toBeNull()
    await resize("dialog-options-content", 401)
    expect(divider()).toHaveProp("color", Colors.light.separator)
    expect(view.getByTestId("dialog-options")).not.toContainElement(divider())
    await resize("dialog-options", 401)
    expect(divider()).toBeNull()
  })

  it("draws the outline of what an answer needs as strong as a field", async () => {
    const view = await render(dialog())
    expect(view.getByTestId("compose-host").props.colorOverrides).toMatchObject(
      { outlineVariant: Colors.light.outline },
    )
  })

  it("reads the small lines of an answer with it", async () => {
    const hint = [{ text: "Monday" }, { text: "3 events, ", strong: "1 over" }]
    const view = await render(
      dialog({ options: [{ label: "A", value: "a", hint }] }),
    )
    const answer = view.getByTestId("dialog-a")
    expect(answer).toHaveTextContent("AMonday3 events, 1 over")
    expect(view.getByText("Monday").props.color).toBe(
      Colors.light.textSecondary,
    )
    expect(view.getByText("1 over").props.color).toBe(Colors.light.text)
  })

  describe("with what an answer needs", () => {
    const withField = (props: Parameters<typeof dialog>[0] = {}) =>
      dialog({
        confirmLabel: "OK",
        options: [
          { label: "A", value: "a" },
          {
            label: "B",
            value: "b",
            content: <Text testID="field">field</Text>,
            hint: [{ text: "Wrong", isError: true }],
          },
        ],
        ...props,
      })

    it("shows it under the picked answer alone, with its lines", async () => {
      const view = await render(withField())
      expect(view.getByTestId("field")).toBeOnTheScreen()
      expect(view.getByText("Wrong").props.color).toBe(Colors.light.error)
      await fireEvent.press(view.getByTestId("dialog-a"))
      expect(view.queryByTestId("field")).toBeNull()
      expect(view.queryByText("Wrong")).toBeNull()
      await fireEvent.press(view.getByTestId("dialog-b"))
      expect(view.getByTestId("field")).toBeOnTheScreen()
    })

    it("keeps it out of the button that the answer is", async () => {
      const view = await render(withField())
      const answer = view.getByTestId("dialog-b")
      expect(answer).toBeSelected()
      expect(answer).not.toContainElement(view.getByTestId("field"))
      expect(view.getByTestId("dialog-options")).toContainElement(
        view.getByTestId("field"),
      )
    })

    it("makes room for the keyboard", async () => {
      const types = (view: Awaited<ReturnType<typeof render>>) =>
        view.getByTestId("dialog").props.modifierTypes as string[]
      const view = await render(withField())
      expect(types(view)).toContain("imePadding")
      await view.rerender(dialog())
      expect(types(view)).not.toContain("imePadding")
    })

    it.each(["light", "dark"] as const)(
      "is readable on the tint in %s",
      (scheme) => {
        const theme = Colors[scheme]
        const ground =
          scheme === "light" ? theme.background : theme.backgroundElement
        const tint = composite(theme.primarySoft, ground)
        for (const text of [theme.error, theme.textSecondary, theme.text])
          expect(contrastRatio(text, tint)).toBeGreaterThanOrEqual(4.5)
        expect(contrastRatio(theme.outline, tint)).toBeGreaterThanOrEqual(3)
      },
    )
  })

  // "Toutes les 2 semaines" and "vendredi" need 240 dp at the default size of the text.
  it.each([
    ["at the end of the line", 411, 1, 2],
    ["under the label of a narrow window", 360, 1, 1],
    ["under the label with large text", 411, 1.3, 1],
    ["at the end of the line of a tablet with the largest text", 800, 2, 2],
  ])("puts a detail %s", async (_, width, scale, columnsOfText) => {
    mockWidth = width
    mockFontScale = scale
    const view = await render(
      dialog({ options: [{ label: "A", value: "a", detail: "friday" }] }),
    )
    const answer = view.getByTestId("dialog-a")
    expect(answer).toHaveTextContent("Afriday")
    expect(view.getByText("friday").props.color).toBe(
      Colors.light.textSecondary,
    )
    // The first child is the circle.
    expect(answer.children).toHaveLength(1 + columnsOfText)
  })

  it("lets the caller follow the answer that is picked", async () => {
    const pick = jest.fn()
    const props = { confirmLabel: "OK", onPick: pick }
    const view = await render(dialog(props))
    await fireEvent.press(view.getByTestId("dialog-a"))
    expect(pick).toHaveBeenCalledWith("a")
    expect(view.getByTestId("dialog-b")).toBeSelected()
    await view.rerender(dialog({ ...props, value: "a" }))
    expect(view.getByTestId("dialog-a")).toBeSelected()
    await fireEvent.press(view.getByTestId("dialog-confirm"))
    expect(select).toHaveBeenCalledWith("a")
  })

  it("says what to read before the answers, and what comes with them", async () => {
    const view = await render(
      dialog({ confirmLabel: "OK", notice: "Changed", notes: ["2 tasks"] }),
    )
    const texts = view
      .getAllByText(/^(?:Changed|A|2 tasks)$/)
      .map((text) => text.props.children)
    expect(texts).toEqual(["Changed", "A", "2 tasks"])
    // With the largest text they must scroll too.
    const scrolled = view.getByTestId("dialog-options")
    expect(scrolled).toContainElement(view.getByText("Changed"))
    expect(scrolled).toContainElement(view.getByText("2 tasks"))
  })

  it.each(["light", "dark"] as const)(
    "deletes with a red button in %s, which can wait",
    async (scheme) => {
      mockScheme = scheme
      const props = { confirmLabel: "Delete", isDestructive: true }
      const view = await render(dialog({ ...props, isConfirmDisabled: true }))
      const confirm = view.getByTestId("dialog-confirm")
      expect(confirm.props.colors).toEqual({
        contentColor: Colors[scheme].destructiveAction,
      })
      await fireEvent.press(confirm)
      expect(select).not.toHaveBeenCalled()
      await view.rerender(dialog(props))
      await fireEvent.press(confirm)
      expect(select).toHaveBeenCalledWith("b")
    },
  )

  it("only asks to confirm when it has no answers", async () => {
    const view = await render(
      dialog({ confirmLabel: "OK", options: [], notes: ["Kept"] }),
    )
    expect(view.queryAllByRole("radio")).toEqual([])
    await fireEvent.press(view.getByTestId("dialog-confirm"))
    expect(select).toHaveBeenCalledWith("b")
  })

  describe("with a last line that opens a page", () => {
    const open = jest.fn()
    const more = { label: "Custom", isSelected: false, onPress: open }

    it("is a button under a divider, not one of the answers", async () => {
      const view = await render(dialog({ more }))
      expect(view.getByTestId("compose-divider")).toBeOnTheScreen()
      expect(view.getAllByRole("radio")).toHaveLength(2)
      const line = view.getByRole("button", { name: "Custom" })
      expect(line).toHaveProp("testID", "dialog-more")
      expect(line).not.toBeSelected()
      expect(line.props.background).toBeUndefined()
      const { top, bottom } = line.props.padding
      expect(top + 24 + bottom).toBeGreaterThanOrEqual(48)
      await fireEvent.press(line)
      expect(open).toHaveBeenCalledTimes(1)
      expect(select).not.toHaveBeenCalled()
      expect(dismiss).not.toHaveBeenCalled()
    })

    it("shows what was made there with the tint of the picked answer", async () => {
      const view = await render(
        dialog({
          more: { ...more, detail: "Every 2 weeks", isSelected: true },
        }),
      )
      const line = view.getByRole("button", { name: "Custom, Every 2 weeks" })
      expect(line.props.background).toBe(
        composite(Colors.light.primarySoft, Colors.light.background),
      )
      expect(view.getByText("Every 2 weeks")).toBeOnTheScreen()
      expect(line).toBeSelected()
      expect(view.getAllByRole("radio")).toHaveLength(2)
      await fireEvent.press(line)
      expect(open).toHaveBeenCalledTimes(1)
    })

    it("is not there for the others", async () => {
      const view = await render(dialog())
      expect(view.queryByTestId("compose-divider")).toBeNull()
      expect(view.queryByTestId("dialog-more")).toBeNull()
    })
  })

  it("renders nothing while hidden", async () => {
    const view = await render(dialog({ visible: false }))
    expect(view.queryByTestId("compose-host")).toBeNull()
  })

  // Material gives the answers only the height that the title and the buttons leave.
  it.each([
    ["a turned phone", 360, 1],
    ["a turned phone with the largest text", 360, 2],
    ["two apps side by side with the largest text", 280, 2],
    ["a low window with the largest text", 599, 2],
  ])("scrolls the title with the answers in %s", async (_, height, scale) => {
    mockHeight = height
    mockFontScale = scale
    const view = await render(dialog({ confirmLabel: "OK" }))
    const scrolled = view.getByTestId("dialog-options")
    expect(scrolled.props.modifierTypes).toContain("verticalScroll")
    expect(scrolled).toContainElement(
      view.getByRole("header", { name: "Title" }),
    )
    expect(scrolled).toContainElement(view.getByTestId("dialog-b"))
    expect(scrolled).not.toContainElement(view.getByTestId("dialog-cancel"))
    expect(scrolled).not.toContainElement(view.getByTestId("dialog-confirm"))
  })

  it.each([
    ["a small phone with the largest text", 640, 2],
    ["the lowest window that is not short", 480, 1],
  ])("keeps the title in place on %s", async (_, height, scale) => {
    mockHeight = height
    mockFontScale = scale
    const view = await render(dialog())
    expect(view.getByTestId("dialog-options")).not.toContainElement(
      view.getByRole("header", { name: "Title" }),
    )
  })

  // At 360 x 280 the large title alone would fill the room that scrolls.
  it.each([
    [640, 1, "headlineSmall"],
    [640, 2, "headlineSmall"],
    [360, 1, "titleMedium"],
    [280, 2, "titleSmall"],
  ])(
    "in a window %s high with text scale %s, has a title of size %s",
    async (height, scale, typography) => {
      mockHeight = height
      mockFontScale = scale
      const view = await render(dialog())
      expect(view.getByText("Title").props.typography).toBe(typography)
    },
  )

  it("keeps the answer that is not confirmed yet when the phone turns", async () => {
    const view = await render(dialog({ confirmLabel: "OK" }))
    await fireEvent.press(view.getByTestId("dialog-a"))
    mockHeight = 360
    await view.rerender(dialog({ confirmLabel: "OK" }))
    expect(view.getAllByRole("header")).toHaveLength(1)
    await fireEvent.press(view.getByTestId("dialog-confirm"))
    expect(select).toHaveBeenCalledWith("a")
  })

  it.each([
    ["the default text", 640, 1, 24, 24],
    ["the largest text", 640, 2, 12, 24],
    ["a turned phone", 360, 1, 24, 8],
    ["a turned phone with the largest text", 360, 2, 12, 8],
  ])(
    "keeps a margin that is no part of the dialog, with %s",
    async (_, height, scale, horizontal, vertical) => {
      mockHeight = height
      mockFontScale = scale
      const view = await render(dialog())
      const { margin, padding } = view.getByTestId("dialog").props
      expect(margin).toMatchObject({ horizontal, vertical })
      // A tap on padding does not close a dialog of Compose.
      expect(padding).toBeUndefined()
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
