import { fireEvent, render, screen } from "@testing-library/react-native"
import { StyleSheet, Text } from "react-native"

import { FormActionRow, FormChoiceRow, FormGroup, FormRow } from "@/design"
import { renderStory } from "@/test-support/gallery"
import { usePlatform } from "@/test-support/platform"
import { Colors, StateOpacity, TypeRamp } from "@/theme"

import * as fixture from "./form-row.gallery"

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

const styleOf = (element: { props: { style?: unknown } } | null) =>
  StyleSheet.flatten(element?.props.style as never) as Record<string, unknown>

describe("on Android", () => {
  usePlatform("android")

  // The first child of a row is its icon, the second its field.
  const columns = (testID: string) => {
    const [icon, field] = screen.getByTestId(testID).children
    if (typeof icon !== "object" || typeof field !== "object")
      throw new Error("Expected an icon and a field")
    return { icon: styleOf(icon), field: styleOf(field) }
  }

  it("keeps the fields in one column, with or without an icon", async () => {
    await render(
      <>
        <FormRow icon="schedule" testID="with">
          <Text>Starts</Text>
        </FormRow>
        <FormRow testID="without">
          <Text>Ends</Text>
        </FormRow>
      </>,
    )
    for (const row of ["with", "without"]) {
      expect(screen.getByTestId(row)).toHaveStyle({ paddingStart: 28, gap: 12 })
      expect(columns(row).icon).toMatchObject({
        width: 24,
        height: 40,
        marginVertical: 8,
      })
      // The field has the whole height of the row to take a tap.
      expect(screen.getByTestId(row)).not.toHaveStyle({ paddingVertical: 8 })
      expect(columns(row).field.paddingVertical).toBe(8)
    }
    // The icon only helps the eye: the field has its own name.
    expect(screen.queryByText("schedule")).toBeNull()
  })

  it("puts the first of several lines beside the icon, at every size of the text", async () => {
    const row = (
      <FormRow icon="notes" multiline testID="notes">
        <Text>Notes</Text>
      </FormRow>
    )
    const line = TypeRamp.body.style.lineHeight ?? 0
    const view = await render(row)
    expect(columns("notes").icon.height).toBe(40)
    expect(columns("notes").field.paddingTop).toBe(8 + (40 - line) / 2)

    mockFontScale = 2
    await view.unmount()
    await render(row)
    expect(columns("notes").icon.height).toBe(2 * line)
    expect(columns("notes").field.paddingTop).toBe(8)
  })

  it("draws a line above each group but the first", async () => {
    await render(
      <>
        <FormGroup first testID="first">
          <Text>Title</Text>
        </FormGroup>
        <FormGroup testID="second">
          <Text>Starts</Text>
        </FormGroup>
      </>,
    )
    expect(screen.getByTestId("first").children).toHaveLength(1)
    expect(screen.getByTestId("second").children).toHaveLength(2)
  })

  it("is one button that says its label, in red when it deletes", async () => {
    const onPress = jest.fn()
    const row = (props: { destructive?: boolean; disabled?: boolean }) => (
      <FormActionRow
        icon="delete"
        label="Delete Event"
        onPress={onPress}
        testID="delete"
        {...props}
      />
    )
    const view = await render(row({ destructive: true }))
    const button = screen.getByRole("button", { name: "Delete Event" })
    expect(screen.getByText("Delete Event")).toHaveStyle({
      color: Colors.light.destructive,
    })
    await fireEvent.press(button)
    expect(onPress).toHaveBeenCalledTimes(1)

    await view.rerender(row({ disabled: true }))
    expect(screen.getByTestId("delete")).toBeDisabled()
    expect(screen.getByTestId("delete")).toHaveStyle({
      opacity: StateOpacity.disabled,
    })
    expect(screen.getByText("Delete Event")).toHaveStyle({
      color: Colors.light.text,
    })
    await fireEvent.press(screen.getByTestId("delete"))
    expect(onPress).toHaveBeenCalledTimes(1)
  })

  it("is one button that says what is picked, with its value under its label", async () => {
    const onPress = jest.fn()
    await render(
      <FormChoiceRow
        icon="repeat"
        label="Repeat"
        value="Every week"
        onPress={onPress}
        testID="repeat"
      />,
    )
    const button = screen.getByRole("button", { name: "Repeat, Every week" })
    expect(button).toHaveTextContent(/RepeatEvery week/u)
    expect(screen.getByText("Every week")).toHaveStyle({
      color: Colors.light.textSecondary,
    })
    // The icon stands in the column of the other rows.
    expect(columns("repeat").icon.width).toBe(24)
    expect(button).toHaveStyle({ paddingStart: 28, gap: 12 })
    await fireEvent.press(button)
    expect(onPress).toHaveBeenCalledTimes(1)
  })

  it("shows a whole form in the gallery", async () => {
    const view = await renderStory(fixture.Page)
    expect(view.getByTestId("gallery-form-row-starts")).toContainElement(
      view.getByTestId("gallery-form-row-starts-field-date"),
    )
    expect(view.getByTestId("gallery-form-row-delete")).toBeOnTheScreen()
    const choice = view.getByTestId("gallery-form-row-choice")
    expect(choice).toHaveTextContent(/RepeatNever/u)
    await fireEvent.press(choice)
    expect(choice).toHaveTextContent(/RepeatEvery week/u)
  })
})
