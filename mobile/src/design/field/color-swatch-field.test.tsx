import { fireEvent, render, screen } from "@testing-library/react-native"
import type { ComponentRef } from "react"
import {
  type Pressable,
  type PressableProps,
  type PressableStateCallbackType,
  type StyleProp,
  StyleSheet,
  type View,
  type ViewStyle,
} from "react-native"

import { haptics } from "@/design/haptics"
import { usePlatform } from "@/test-support/platform"
import { Colors, MinTouchTarget, Radii, StateOpacity } from "@/theme"

import {
  ColorSwatchField,
  type ColorSwatchFieldProps,
  SwatchSize,
} from "./color-swatch-field"

jest.mock("@/design/haptics", () => ({
  haptics: { selection: jest.fn() },
}))

const mockPressableProps = jest.fn<void, [PressableProps]>()
jest.mock("react-native/Libraries/Components/Pressable/Pressable", () => {
  const { createElement, forwardRef } =
    jest.requireActual<typeof import("react")>("react")
  const Actual = jest.requireActual<{ default: typeof Pressable }>(
    "react-native/Libraries/Components/Pressable/Pressable",
  ).default
  return {
    __esModule: true,
    default: forwardRef<ComponentRef<typeof View>, PressableProps>(
      (props, ref) => {
        mockPressableProps(props)
        return createElement(Actual, { ...props, ref })
      },
    ),
  }
})

beforeEach(() => {
  mockPressableProps.mockClear()
  jest.mocked(haptics.selection).mockClear()
})

const hidden = { includeHiddenElements: true } as const

const options = [
  { color: "#E91E63", label: "Pink" },
  { color: "#3F51B5", label: "Indigo" },
  { color: "#009688", label: "Teal" },
] as const

async function renderField(props: Partial<ColorSwatchFieldProps> = {}) {
  const onChange = jest.fn()
  const view = await render(
    <ColorSwatchField
      testID="color"
      label="Color"
      options={options}
      value="#3F51B5"
      onChange={onChange}
      {...props}
    />,
  )
  return { onChange, view }
}

// SF Symbols take a size, the Material font a font size.
const iconSize = () => {
  const { props } = screen.getByTestId("color-#3F51B5-check", hidden)
  const { fontSize, width } = StyleSheet.flatten(props.style) ?? {}
  return props.size ?? fontSize ?? width
}

const swatchProps = (color: string) => {
  const props = mockPressableProps.mock.calls
    .map(([call]) => call)
    .filter((call) => call.testID === `color-${color}`)
    .at(-1)
  if (props === undefined) throw new Error(`no swatch for ${color}`)
  return props
}

const swatchStyle = (color: string, pressed = false) => {
  const { style } = swatchProps(color)
  if (typeof style !== "function") throw new Error("expected a style callback")
  return style({ pressed } as PressableStateCallbackType) as Record<
    string,
    unknown
  >
}

describe("on Android", () => {
  usePlatform("android")

  it("is a radio group of named radios with only the value checked", async () => {
    await renderField()
    expect(
      screen.getByTestId("color-#E91E63").parent?.parent?.props
        .accessibilityRole,
    ).toBe("radiogroup")
    for (const option of options) {
      const swatch = screen.getByTestId(`color-${option.color}`)
      expect(swatch.props.accessibilityRole).toBe("radio")
      expect(swatch.props.accessibilityLabel).toBe(option.label)
      expect(swatch.props.accessibilityState).toEqual({
        checked: option.color === "#3F51B5",
        disabled: false,
      })
    }
  })

  it("ripples inside the circle when enabled", async () => {
    await renderField()
    expect(swatchProps("#E91E63").android_ripple).toEqual({
      color: Colors.light.ripple,
      foreground: true,
    })
    expect(swatchStyle("#E91E63").overflow).toBe("hidden")
    expect(swatchStyle("#E91E63", true).opacity).toBe(1)
  })

  it("draws no ripple when disabled", async () => {
    await renderField({ disabled: true })
    expect(swatchProps("#E91E63").android_ripple).toBeUndefined()
  })
})

describe("on iOS", () => {
  usePlatform("ios")

  it("renders named buttons with the value selected", async () => {
    await renderField()
    for (const option of options) {
      const swatch = screen.getByTestId(`color-${option.color}`)
      expect(swatch.props.accessibilityRole).toBe("button")
      expect(swatch.props.accessibilityLabel).toBe(option.label)
      expect(swatch.props.accessibilityState).toEqual({
        selected: option.color === "#3F51B5",
        disabled: false,
      })
    }
  })

  it("dims while pressed and draws no ripple", async () => {
    await renderField()
    expect(swatchProps("#E91E63").android_ripple).toBeUndefined()
    expect(swatchStyle("#E91E63", true).opacity).toBe(StateOpacity.pressed)
    expect(swatchStyle("#E91E63").opacity).toBe(1)
  })

  it("does not dim a disabled swatch while pressed", async () => {
    await renderField({ disabled: true })
    expect(swatchStyle("#E91E63", true).opacity).toBe(1)
  })
})

describe.each(["ios", "android"] as const)("on %s", (platform) => {
  usePlatform(platform)

  it("reports the pressed option's color verbatim with a selection tick", async () => {
    const { onChange } = await renderField()
    await fireEvent.press(screen.getByTestId("color-#009688"))
    expect(onChange).toHaveBeenCalledWith("#009688")
    expect(haptics.selection).toHaveBeenCalledTimes(1)
  })

  it("draws a compact circle padded to the touch target", async () => {
    await renderField()
    const style = swatchStyle("#E91E63")
    expect(SwatchSize).toBe(32)
    expect(style).toMatchObject({
      width: SwatchSize,
      height: SwatchSize,
      borderRadius: Radii.pill,
    })
    expect(SwatchSize + 2 * Number(swatchProps("#E91E63").hitSlop)).toBe(
      MinTouchTarget,
    )
  })

  // The numbers are written out: the circles of a present caller must not move.
  it.each([
    [undefined, { circle: 32, ring: -4, check: 16 }],
    ["regular", { circle: 32, ring: -4, check: 16 }],
    ["small", { circle: 28, ring: -5, check: 14 }],
  ] as const)(
    "draws size %s with a full touch target",
    async (size, expected) => {
      await renderField(size === undefined ? {} : { size })
      expect(swatchStyle("#3F51B5")).toMatchObject({
        width: expected.circle,
        height: expected.circle,
        borderRadius: Radii.pill,
      })
      expect(expected.circle + 2 * Number(swatchProps("#3F51B5").hitSlop)).toBe(
        MinTouchTarget,
      )
      expect(
        StyleSheet.flatten(
          screen.getByTestId("color-#3F51B5-ring").props.style,
        ),
      ).toEqual({
        position: "absolute",
        borderRadius: Radii.pill,
        borderWidth: 2,
        borderColor: "#3F51B5",
        top: expected.ring,
        left: expected.ring,
        right: expected.ring,
        bottom: expected.ring,
      })
      expect(iconSize()).toBe(expected.check)
      const row = screen.getByTestId("color-#3F51B5").parent?.parent
      expect(StyleSheet.flatten(row?.props.style)).toEqual({
        flexDirection: "row",
        flexWrap: "wrap",
        gap: 16,
        // The ring stays inside the row.
        paddingVertical: -expected.ring,
        paddingHorizontal: -expected.ring,
      })
    },
  )

  it("spreads a grouped row from edge to edge at both sizes", async () => {
    for (const size of ["regular", "small"] as const) {
      const { view } = await renderField({ variant: "grouped", size })
      const row = screen.getByTestId("color-#3F51B5").parent?.parent
      expect(StyleSheet.flatten(row?.props.style)).toMatchObject({
        justifyContent: "space-between",
        paddingHorizontal: 0,
      })
      await view.unmount()
    }
  })

  it("marks only the selected swatch with a white check and a tinted ring", async () => {
    await renderField()
    expect(screen.getByTestId("color-#3F51B5-check", hidden)).toBeOnTheScreen()
    expect(
      StyleSheet.flatten(screen.getByTestId("color-#3F51B5-ring").props.style),
    ).toMatchObject({ borderColor: "#3F51B5", position: "absolute", top: -4 })
    expect(screen.queryByTestId("color-#E91E63-check", hidden)).toBeNull()
    expect(screen.queryByTestId("color-#E91E63-ring")).toBeNull()
    expect(swatchStyle("#E91E63")).not.toHaveProperty("borderWidth")
  })

  it("ignores presses and marks every swatch disabled", async () => {
    const { onChange } = await renderField({ disabled: true })
    for (const option of options) {
      const swatch = screen.getByTestId(`color-${option.color}`)
      expect(swatch.props.accessibilityState.disabled).toBe(true)
      await fireEvent.press(swatch)
    }
    expect(onChange).not.toHaveBeenCalled()
    expect(haptics.selection).not.toHaveBeenCalled()
    expect(
      StyleSheet.flatten(screen.getByTestId("color-label").props.style),
    ).toMatchObject({ opacity: StateOpacity.disabled })
  })

  it("renders the label and the error", async () => {
    await renderField({ error: "Choose a color." })
    expect(screen.getByTestId("color-label")).toHaveTextContent("Color")
    expect(screen.getByTestId("color-error")).toHaveTextContent(
      "Choose a color.",
    )
  })

  it("renders no error by default", async () => {
    await renderField()
    expect(screen.queryByTestId("color-error")).toBeNull()
  })

  it("speaks the error through every swatch's hint", async () => {
    await renderField({ error: "Choose a color." })
    for (const option of options) {
      expect(
        screen.getByTestId(`color-${option.color}`).props.accessibilityHint,
      ).toBe("Choose a color.")
    }
  })

  it("gives the swatches no hint without an error", async () => {
    await renderField()
    expect(
      screen.getByTestId("color-#E91E63").props.accessibilityHint,
    ).toBeUndefined()
  })

  it("merges the caller style last", async () => {
    const { view } = await renderField({ style: { marginTop: 7 } })
    const root = view.toJSON() as unknown as {
      props: { style: StyleProp<ViewStyle> }
    }
    expect(StyleSheet.flatten(root.props.style)).toMatchObject({
      marginTop: 7,
    })
  })
})
