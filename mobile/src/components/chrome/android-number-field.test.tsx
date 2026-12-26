import { fireEvent, render } from "@testing-library/react-native"
import { useState } from "react"
import { AccessibilityInfo } from "react-native"

import { usePlatform } from "@/test-support/platform"
import { Colors } from "@/theme"

import { AndroidNumberField } from "./android-number-field"

const onChange = jest.fn()

function Field({
  initial = 10,
  min = 1,
  max = 365,
}: {
  initial?: number
  min?: number
  max?: number
}) {
  const [value, setValue] = useState(initial)
  return (
    <AndroidNumberField
      label="Nombre de fois"
      value={value}
      onChange={(next) => {
        onChange(next)
        setValue(next)
      }}
      min={min}
      max={max}
      format={(number) => `${number} fois`}
      decreaseLabel="Diminuer"
      increaseLabel="Augmenter"
      testID="times"
    />
  )
}

async function open(props: Parameters<typeof Field>[0] = {}) {
  const view = await render(<Field {...props} />)
  const input = () => view.getByTestId("times")
  return {
    view,
    text: () => input().props.value,
    enter: () => fireEvent(input(), "focus"),
    leave: () => fireEvent(input(), "blur"),
    // A key of the keyboard, where the caret stands.
    key: (key: string) => {
      const { value, selection } = input().props
      const start =
        key === "Backspace" && selection.start === selection.end
          ? Math.max(0, selection.start - 1)
          : selection.start
      const digit = key === "Backspace" ? "" : key
      return fireEvent.changeText(
        input(),
        value.slice(0, start) + digit + value.slice(selection.end),
      )
    },
    type: (typed: string) => fireEvent.changeText(input(), typed),
    submit: () => fireEvent(input(), "submitEditing"),
    press: (button: "decrease" | "increase") =>
      fireEvent.press(view.getByTestId(`times-${button}`)),
  }
}

describe("AndroidNumberField", () => {
  usePlatform("android")

  let announce: jest.SpyInstance

  beforeEach(() => {
    onChange.mockClear()
    announce = jest
      .spyOn(AccessibilityInfo, "announceForAccessibility")
      .mockImplementation(() => {})
  })

  afterEach(() => {
    announce.mockRestore()
  })

  it("is named by its label alone, and its value is what it holds", async () => {
    const { view, press, enter, type } = await open()
    const field = () => view.getByLabelText("Nombre de fois", { exact: true })
    expect(field().props.value).toBe("10 fois")
    expect(view.getByRole("button", { name: "Diminuer" })).toBeTruthy()
    expect(view.getByRole("button", { name: "Augmenter" })).toBeTruthy()
    await press("increase")
    expect(field().props.value).toBe("11 fois")
    await enter()
    await type("")
    expect(field().props.value).toBe("")
  })

  it("goes one by one with the buttons, and says the new number", async () => {
    const { press, text } = await open()
    await press("increase")
    expect(onChange).toHaveBeenLastCalledWith(11)
    expect(announce).toHaveBeenLastCalledWith("11 fois")
    await press("decrease")
    await press("decrease")
    expect(onChange).toHaveBeenLastCalledWith(9)
    expect(text()).toBe("9 fois")
  })

  it.each([
    ["decrease" as const, 1],
    ["increase" as const, 365],
  ])("stops the button %s at %d", async (button, initial) => {
    const { view, press, text } = await open({ initial })
    expect(
      view.getByTestId(`times-${button}`).props.accessibilityState.disabled,
    ).toBe(true)
    await press(button)
    expect(onChange).not.toHaveBeenCalled()
    expect(text()).toBe(`${initial} fois`)
  })

  it("shows the bare number, all selected, while it is typed", async () => {
    const { view, enter, type, leave, text } = await open()
    await enter()
    expect(text()).toBe("10")
    expect(view.getByTestId("times").props.selection).toEqual({
      start: 0,
      end: 2,
    })
    await type("2")
    await type("25")
    expect(onChange.mock.calls).toEqual([[2], [25]])
    expect(announce).not.toHaveBeenCalled()
    await leave()
    expect(text()).toBe("25 fois")
  })

  it("keeps no part of the number selected once the field is left", async () => {
    const { view, enter, leave, text } = await open()
    await enter()
    await leave()
    expect(text()).toBe("10 fois")
    expect(view.getByTestId("times").props.selection).toEqual({
      start: 0,
      end: 0,
    })
  })

  it("does not give the same number twice", async () => {
    const { enter, type } = await open()
    await enter()
    await type("1")
    await type("10")
    await type("010")
    expect(onChange.mock.calls).toEqual([[1], [10]])
  })

  it.each([["" as const], ["0" as const]])(
    "waits on %p, and shows the last number again after it",
    async (draft) => {
      const { enter, type, leave, submit, text } = await open()
      await enter()
      await type(draft)
      expect(text()).toBe(draft)
      await leave()
      expect(text()).toBe("10 fois")
      await enter()
      await type(draft)
      await submit()
      expect(text()).toBe("10 fois")
      expect(onChange).not.toHaveBeenCalled()
    },
  )

  it("waits on a number under its least", async () => {
    const { enter, type, text } = await open({ initial: 20, min: 10 })
    await enter()
    await type("1")
    expect(text()).toBe("1")
    expect(onChange).not.toHaveBeenCalled()
    await type("15")
    expect(onChange).toHaveBeenLastCalledWith(15)
  })

  it("starts again from the last number when a button ends an empty field", async () => {
    const { enter, type, press, text } = await open()
    await enter()
    await type("")
    await press("increase")
    expect(text()).toBe("11")
    expect(onChange).toHaveBeenLastCalledWith(11)
  })

  it("puts the caret after a number that a button gave", async () => {
    const { enter, press, key, text } = await open()
    await enter()
    await key("Backspace")
    await press("increase")
    expect(text()).toBe("11")
    await key("Backspace")
    expect(text()).toBe("1")
    await press("decrease")
    await key("5")
    expect(text()).toBe("15")
    expect(onChange).toHaveBeenLastCalledWith(15)
  })

  it.each([
    ["400", "365", 365],
    ["12345678", "365", 365],
    ["-7,5", "75", 75],
    ["007", "7", 7],
  ])("makes %s the number %s", async (typed, kept, number) => {
    const { enter, type, text } = await open()
    await enter()
    await type(typed)
    expect(text()).toBe(kept)
    expect(onChange).toHaveBeenLastCalledWith(number)
  })

  it("follows a number that its owner changes, typed in or not", async () => {
    const field = (value: number) => (
      <AndroidNumberField
        label="Toutes les"
        value={value}
        onChange={onChange}
        min={1}
        max={99}
        decreaseLabel="Diminuer"
        increaseLabel="Augmenter"
        testID="every"
      />
    )
    const view = await render(field(2))
    expect(view.getByTestId("every").props.value).toBe("2")
    await view.rerender(field(3))
    expect(view.getByTestId("every").props.value).toBe("3")
    await fireEvent(view.getByTestId("every"), "focus")
    await view.rerender(field(40))
    expect(view.getByTestId("every").props.value).toBe("40")
    expect(view.getByTestId("every").props.selection).toEqual({
      start: 2,
      end: 2,
    })
  })

  it("takes the colors of the app, with an outline that is not pink", async () => {
    const { view } = await open()
    const field = view.getByTestId("times").props
    expect(field.colors).toEqual({
      unfocusedIndicatorColor: Colors.light.outline,
      focusedIndicatorColor: Colors.light.text,
      unfocusedTextColor: Colors.light.text,
      focusedTextColor: Colors.light.text,
      errorTextColor: Colors.light.text,
      unfocusedLabelColor: Colors.light.textSecondary,
      focusedLabelColor: Colors.light.text,
      cursorColor: Colors.light.primary,
    })
    expect(field.textSelectionColors).toEqual({
      handleColor: Colors.light.primary,
    })
  })

  it("asks for the digits of the phone and ends with Done", async () => {
    const { view } = await open()
    expect(view.getByTestId("times")).toHaveProp("keyboardType", "number")
    expect(view.getByTestId("times")).toHaveProp("returnKeyType", "done")
  })
})
