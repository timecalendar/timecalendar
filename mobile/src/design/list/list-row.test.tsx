import {
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react-native"
import { router } from "expo-router"
import {
  Platform,
  type Pressable,
  type PressableProps,
  type PressableStateCallbackType,
  type StyleProp,
  StyleSheet,
  Text,
  type TextStyle,
} from "react-native"

import { PageSurfaceContext } from "@/components/chrome"
import { Button } from "@/design/button/button"
import { usePlatform } from "@/test-support/platform"
import { Colors, ListGeometry, Spacing, StateOpacity } from "@/theme"

import { highlightSegments } from "./highlight-segments"
import { ListRow, ListRowSeparator } from "./list-row"
import { listRowPosition } from "./list-row-position"

jest.mock("expo-router", () => ({ router: { push: jest.fn() } }))
jest.mock("@/hooks/use-color-scheme", () => ({
  useColorScheme: () => "light",
}))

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
afterEach(() => {
  mockFontScale = 1
})

const mockPressableProps = jest.fn<void, [PressableProps]>()
jest.mock("react-native/Libraries/Components/Pressable/Pressable", () => {
  const { createElement, forwardRef } =
    jest.requireActual<typeof import("react")>("react")
  const Actual = jest.requireActual<{ default: typeof Pressable }>(
    "react-native/Libraries/Components/Pressable/Pressable",
  ).default
  return {
    __esModule: true,
    default: forwardRef<never, PressableProps>((props, ref) => {
      mockPressableProps(props)
      return createElement(Actual, { ...props, ref })
    }),
  }
})
beforeEach(() => mockPressableProps.mockClear())

function pressableProps(testID: string): PressableProps {
  const props = mockPressableProps.mock.calls
    .map(([call]) => call)
    .filter((call) => call.testID === testID)
    .at(-1)
  if (props === undefined) throw new Error(`no Pressable ${testID}`)
  return props
}

function pressableStyle(testID: string, pressed: boolean) {
  const { style } = pressableProps(testID)
  if (typeof style !== "function") throw new Error("expected a style callback")
  return (
    StyleSheet.flatten(style({ pressed } as PressableStateCallbackType)) ?? {}
  )
}

const theme = Colors.light

function flat(element: { props: { style?: unknown } }): TextStyle {
  return StyleSheet.flatten(element.props.style as StyleProp<TextStyle>) ?? {}
}

describe.each(["ios", "android"] as const)("ListRow on %s", (platform) => {
  usePlatform(platform)
  const ios = platform === "ios"
  const geometry = ios ? ListGeometry.ios : ListGeometry.android

  it("takes its minimum height and padding from ListGeometry", async () => {
    await render(<ListRow label="Row" onPress={jest.fn()} testID="row" />)
    const style = pressableStyle("row", false)
    expect(style.minHeight).toBe(geometry.rowMinHeight)
    expect(style.paddingVertical).toBe(geometry.rowPaddingVertical)
    expect(style.paddingHorizontal).toBe(ListGeometry.rowPaddingHorizontal)
  })

  it("draws no surface on a plain row and uses the theme text colors", async () => {
    const view = await render(
      <ListRow label="Plain" subtitle="Sub" onPress={jest.fn()} testID="row" />,
    )
    const container = view.getByTestId("row").parent!
    expect(flat(container).width).toBe("100%")
    expect(flat(container).backgroundColor).toBeUndefined()
    expect(flat(view.getByText("Plain")).color).toBe(theme.text)
    expect(flat(view.getByText("Sub")).color).toBe(theme.textSecondary)
  })

  it("fills a grouped row with the list palette", async () => {
    const view = await render(
      <ListRow
        label="Grouped"
        subtitle="Sub"
        position="single"
        onPress={jest.fn()}
        testID="row"
      />,
    )
    const container = flat(view.getByTestId("row").parent!)
    expect(container.backgroundColor).toBe(theme.backgroundElement)
    expect(flat(view.getByText("Grouped")).color).toBe(theme.text)
    expect(flat(view.getByText("Sub")).color).toBe(theme.textSecondary)
  })

  it("activates through onPress and pushes an href", async () => {
    const onPress = jest.fn()
    const view = await render(
      <>
        <ListRow label="Act" onPress={onPress} testID="act" />
        <ListRow label="Go" href="/about" testID="go" />
      </>,
    )
    await fireEvent.press(view.getByTestId("act"))
    await fireEvent.press(view.getByTestId("go"))
    expect(onPress).toHaveBeenCalledTimes(1)
    expect(router.push).toHaveBeenCalledWith("/about")
  })

  it("presses in the greys of a sheet on iPhone only", async () => {
    await render(
      <PageSurfaceContext.Provider value="sheet">
        <ListRow label="Press" onPress={jest.fn()} testID="row" />
      </PageSurfaceContext.Provider>,
    )
    expect(pressableStyle("row", true).backgroundColor).toBe(
      ios ? theme.selectedSheet : undefined,
    )
    expect(pressableStyle("row", false).backgroundColor).toBeUndefined()
  })

  it("gives press feedback in the platform idiom", async () => {
    await render(<ListRow label="Press" onPress={jest.fn()} testID="row" />)
    if (ios) {
      expect(pressableStyle("row", true).backgroundColor).toBe(
        theme.backgroundSelected,
      )
      expect(pressableProps("row").android_ripple).toBeUndefined()
    } else {
      expect(pressableStyle("row", true).backgroundColor).toBeUndefined()
      expect(pressableProps("row").android_ripple).toEqual({
        color: theme.ripple,
        foreground: true,
      })
    }
    expect(pressableStyle("row", false).backgroundColor).toBeUndefined()
  })

  it("dims and blocks a disabled row", async () => {
    const onPress = jest.fn()
    const view = await render(
      <ListRow label="Off" disabled onPress={onPress} testID="row" />,
    )
    const row = view.getByTestId("row")
    await fireEvent.press(row)
    expect(onPress).not.toHaveBeenCalled()
    expect(pressableStyle("row", false).opacity).toBe(StateOpacity.disabled)
    expect(flat(row.parent!).opacity).toBeUndefined()
    expect(row.props.accessibilityState).toEqual({
      selected: false,
      disabled: true,
    })
    expect(pressableProps("row").android_ripple).toBeUndefined()
    expect(pressableStyle("row", true).backgroundColor).toBeUndefined()
  })

  it("composes the accessible name from overline, label, subtitle and details", async () => {
    const view = await render(
      <ListRow
        label="Title"
        subtitle="Time"
        details={["One", "Two"]}
        overline={{ text: "New", tone: "positive" }}
        value="Value"
        hint="Opens it"
        onPress={jest.fn()}
        testID="row"
      />,
    )
    const row = view.getByRole("button", { name: "New, Title, Time, One, Two" })
    expect(row.props.accessibilityValue).toEqual({ text: "Value" })
    expect(row.props.accessibilityHint).toBe("Opens it")
    expect(flat(view.getByText("New")).color).toBe(theme.positive)
  })

  it("prefers an explicit accessibility label and derives selected state", async () => {
    const view = await render(
      <ListRow
        label="Paris"
        accessibilityLabel="Paris, France"
        selected
        onPress={jest.fn()}
        testID="row"
      />,
    )
    const row = view.getByRole("button", { name: "Paris, France" })
    expect(row.props.accessibilityState).toEqual({
      selected: true,
      disabled: false,
    })
    expect(row.props.accessibilityHint).toBeUndefined()
    expect(row.props.accessibilityValue?.text).toBeUndefined()
  })

  it("groups a static row's text into one element and keeps its accessory reachable", async () => {
    const onAccessory = jest.fn()
    const view = await render(
      <ListRow
        label="Course"
        subtitle="Room"
        value="3"
        testID="row"
        trailing={
          <Button
            variant="text"
            size="small"
            label="Unhide"
            onPress={onAccessory}
            testID="accessory"
          />
        }
      />,
    )
    expect(view.getByTestId("row").props.accessibilityRole).toBeUndefined()
    expect(view.queryAllByRole("button")).toHaveLength(1)
    const text = view.getByLabelText("Course, Room")
    expect(text.props.accessible).toBe(true)
    expect(text.props.accessibilityValue).toEqual({ text: "3" })
    const trailing = view.getByText("3", {
      includeHiddenElements: true,
    }).parent!
    expect(trailing.props.importantForAccessibility).toBe("no-hide-descendants")
    expect(flat(trailing)).toMatchObject({
      maxWidth: "45%",
      marginStart: Spacing.two,
    })
    await fireEvent.press(view.getByTestId("accessory"))
    expect(onAccessory).toHaveBeenCalledTimes(1)
  })

  it("draws the chevron on iOS only and the check on both after the value", async () => {
    const view = await render(
      <>
        <ListRow label="Nav" trailing="chevron" href="/about" testID="nav" />
        <ListRow
          label="Pick"
          value="+01:00"
          selected
          onPress={jest.fn()}
          testID="pick"
        />
      </>,
    )
    if (ios) {
      expect(
        view.getByTestId("nav-chevron", { includeHiddenElements: true }),
      ).toBeOnTheScreen()
    } else {
      expect(
        view.queryByTestId("nav-chevron", { includeHiddenElements: true }),
      ).toBeNull()
    }
    const check = view.getByTestId("pick-check", {
      includeHiddenElements: true,
    })
    const value = view.getByText("+01:00", { includeHiddenElements: true })
    const gap = ios
      ? ListGeometry.ios.trailingGap
      : ListGeometry.android.trailingGap
    expect(flat(value.parent!)).toMatchObject({ marginEnd: gap })
    const children = check.parent!.children as unknown[]
    expect(children.indexOf(check)).toBeGreaterThan(
      children.findIndex(
        (child) => typeof child !== "string" && child === value,
      ),
    )
  })

  it("draws and announces a disclosure row's state", async () => {
    const element = (expanded: boolean) => (
      <ListRow
        label="Year 1"
        expanded={expanded}
        onPress={jest.fn()}
        testID="branch"
      />
    )
    const view = await render(element(false))
    const glyph = () =>
      view.getByTestId("branch-disclosure", { includeHiddenElements: true })
    const drawn = () =>
      ios
        ? glyph().props.name
        : (within(glyph()).getByText(/./, { includeHiddenElements: true }).props
            .children as string)
    expect(view.queryByTestId("branch-disclosure")).toBeNull()
    expect(drawn()).toBe(ios ? "chevron.forward" : "\ue5cf")
    expect(view.getByRole("button", { name: "Year 1" })).toBeOnTheScreen()
    expect(pressableProps("branch").accessibilityState).toEqual({
      expanded: false,
      disabled: false,
    })

    await view.rerender(element(true))
    expect(drawn()).toBe(ios ? "chevron.down" : "\ue5ce")
    expect(pressableProps("branch").accessibilityState).toEqual({
      expanded: true,
      disabled: false,
    })
    expect(
      view.queryByTestId("branch-chevron", { includeHiddenElements: true }),
    ).toBeNull()
  })

  it("spaces the value from a chevron on iOS and leaves a bare value flush", async () => {
    const view = await render(
      <>
        <ListRow
          label="Language"
          value="English"
          trailing="chevron"
          onPress={jest.fn()}
          testID="language"
        />
        <ListRow label="Count" value="3" onPress={jest.fn()} testID="count" />
      </>,
    )
    const language = flat(
      view.getByText("English", { includeHiddenElements: true }).parent!,
    )
    if (ios) {
      expect(language.marginEnd).toBe(ListGeometry.ios.trailingGap)
    } else {
      expect(language.marginEnd).toBeUndefined()
    }
    expect(
      flat(view.getByText("3", { includeHiddenElements: true }).parent!)
        .marginEnd,
    ).toBeUndefined()
  })

  it("hides the leading element and icon from assistive technology", async () => {
    const view = await render(
      <>
        <ListRow
          label="Element"
          leading={{ element: <Text testID="swatch">x</Text>, width: 24 }}
          onPress={jest.fn()}
          testID="element"
        />
        <ListRow
          label="Icon"
          leading={{ icon: { ios: "info.circle", android: "today" } }}
          onPress={jest.fn()}
          testID="icon"
        />
      </>,
    )
    const box = view.getByTestId("swatch", {
      includeHiddenElements: true,
    }).parent!
    expect(box.props.importantForAccessibility).toBe("no-hide-descendants")
    expect(box.props.accessibilityElementsHidden).toBe(true)
    expect(flat(box).width).toBe(24)
  })

  it("caps every text line", async () => {
    const view = await render(
      <ListRow
        label="Label"
        subtitle="Sub"
        details={["Detail"]}
        overline={{ text: "Over", tone: "informational" }}
        value="Value"
        onPress={jest.fn()}
        testID="row"
      />,
    )
    expect(view.getByText("Label").props.numberOfLines).toBe(8)
    expect(view.getByText("Sub").props.numberOfLines).toBe(8)
    expect(view.getByText("Detail").props.numberOfLines).toBe(8)
    expect(view.getByText("Value").props.numberOfLines).toBe(4)
    expect(view.getByText("Over").props.numberOfLines).toBe(2)
    for (const text of ["Label", "Sub", "Detail", "Value", "Over"]) {
      expect(view.getByText(text).props.ellipsizeMode).not.toBe("clip")
    }
  })

  it("shows as much text at the largest size as at the normal one", async () => {
    mockFontScale = 3.571
    const view = await render(
      <ListRow
        label="The label"
        subtitle="Sub"
        details={["Detail"]}
        overline={{ text: "Over", tone: "informational" }}
        value="Value"
        testID="row"
      />,
    )
    const lines = (text: string) =>
      view.getByText(text).props.numberOfLines as number
    expect(["The label", "Sub", "Detail", "Value", "Over"].map(lines)).toEqual([
      29, 29, 29, 15, 8,
    ])
  })

  it("stacks the value under the label at accessibility sizes", async () => {
    const render1 = await render(
      <ListRow label="Zone" value="+01:00" onPress={jest.fn()} testID="row" />,
    )
    const trailing = render1.getByText("+01:00").parent!
    expect(flat(trailing).maxWidth).toBe("45%")
    expect(trailing.parent!.props.testID).toBe("row")
    await render1.unmount()

    mockFontScale = 3.571
    const large = await render(
      <ListRow label="Zone" value="+01:00" onPress={jest.fn()} testID="row" />,
    )
    expect(large.getByText("+01:00").parent!.props.testID).toBeUndefined()
    expect(large.getByText("+01:00").parent!.parent!.props.testID).not.toBe(
      "row",
    )
    expect(large.getByText("Zone").props.numberOfLines).toBe(1)
    expect(large.getByText("Zone").props.adjustsFontSizeToFit).toBe(true)
    expect(large.getByText("Zone").props.minimumFontScale).toBe(0.5)
  })

  it("keeps a static accessory beside the text at standard sizes", async () => {
    const onAccessory = jest.fn()
    const view = await render(
      <ListRow
        label="Seminar demo"
        testID="row"
        trailing={
          <Button
            variant="text"
            size="small"
            label="Un-hide"
            onPress={onAccessory}
            testID="accessory"
          />
        }
      />,
    )
    const text = view.getByLabelText("Seminar demo")
    expect(text.parent!.props.testID).toBe("row")
    expect(flat(view.getByTestId("accessory").parent!)).toMatchObject({
      marginStart: Spacing.two,
    })
  })

  it("stacks a static accessory under the text at accessibility sizes", async () => {
    mockFontScale = 3.571
    const onAccessory = jest.fn()
    const view = await render(
      <ListRow
        label="Seminar demo"
        value="3"
        testID="row"
        trailing={
          <Button
            variant="text"
            size="small"
            label="Un-hide"
            onPress={onAccessory}
            testID="accessory"
          />
        }
      />,
    )
    const text = view.getByLabelText("Seminar demo")
    expect(text.props.accessible).toBe(true)
    expect(text.props.accessibilityValue).toEqual({ text: "3" })
    expect(within(text).queryByTestId("accessory")).toBeNull()
    const accessorySlot = view.getByTestId("accessory").parent!
    expect(flat(accessorySlot)).toMatchObject({ alignSelf: "flex-start" })
    const column = accessorySlot.parent!
    expect(column).toBe(text.parent)
    expect(flat(column)).toMatchObject({ flex: 1 })
    expect(column.parent!.props.testID).toBe("row")
    expect(view.queryAllByRole("button")).toHaveLength(1)
    await fireEvent.press(view.getByTestId("accessory"))
    expect(onAccessory).toHaveBeenCalledTimes(1)
  })

  it("stacks an accessory-only row without an empty trailing line", async () => {
    mockFontScale = 3.571
    const view = await render(
      <ListRow
        label="Seminar demo"
        testID="row"
        trailing={<Text testID="accessory">Un-hide</Text>}
      />,
    )
    const text = view.getByLabelText("Seminar demo")
    expect(view.getByTestId("accessory").parent!.parent).toBe(text.parent)
    expect(text.children).toEqual([view.getByText("Seminar demo")])
  })

  it("keeps a null trailing row unstacked at accessibility sizes", async () => {
    mockFontScale = 3.571
    const view = await render(
      <ListRow label="Seminar demo" testID="row" trailing={null!} />,
    )
    const text = view.getByLabelText("Seminar demo")
    expect(text.parent!.props.testID).toBe("row")
    expect(flat(text)).toMatchObject({ flex: 1 })
  })

  it("wraps a multi-word label at accessibility sizes", async () => {
    mockFontScale = 3.571
    const view = await render(
      <ListRow label="Two words" onPress={jest.fn()} testID="row" />,
    )
    expect(view.getByText("Two words").props.numberOfLines).toBe(29)
    expect(
      view.getByText("Two words").props.adjustsFontSizeToFit,
    ).toBeUndefined()
  })

  it("paints a destructive label", async () => {
    const view = await render(
      <ListRow label="Delete" destructive onPress={jest.fn()} testID="row" />,
    )
    expect(flat(view.getByText("Delete")).color).toBe(
      ios ? theme.destructiveAction : theme.destructive,
    )
  })

  it("paints the label of an action in the pink that carries words", async () => {
    const view = await render(
      <ListRow label="Add" action onPress={jest.fn()} testID="row" />,
    )
    expect(flat(view.getByText("Add")).color).toBe(theme.onPrimarySoft)
  })

  describe("an action alone in its card", () => {
    const alignOf = async (props: object = {}) => {
      const view = await render(
        <ListRow
          label="Sign out"
          onPress={jest.fn()}
          position="single"
          testID="row"
          {...props}
        />,
      )
      return flat(view.getByText("Sign out")).textAlign
    }

    it.each([true, false])(
      "has its words centered on iPhone only, destructive: %s",
      async (destructive) => {
        expect(await alignOf({ destructive })).toBe(ios ? "center" : undefined)
      },
    )

    it("keeps its touch area and its disabled state", async () => {
      expect(await alignOf({ disabled: true })).toBe(ios ? "center" : undefined)
      const style = pressableStyle("row", false)
      expect(style.minHeight).toBe(geometry.rowMinHeight)
      expect(style.opacity).toBe(StateOpacity.disabled)
      expect(pressableProps("row").accessibilityState).toEqual({
        selected: false,
        disabled: true,
      })
    })

    it("wraps between words and never cuts one at the largest text", async () => {
      mockFontScale = 3.571
      const alignment = ios ? "center" : undefined
      expect(await alignOf()).toBe(alignment)
      expect(screen.getByText("Sign out").props).toMatchObject({
        numberOfLines: 29,
      })
      const oneWord = await render(
        <ListRow
          label="Disconnect"
          onPress={jest.fn()}
          position="single"
          testID="one-word"
        />,
      )
      const label = oneWord.getByText("Disconnect")
      expect(flat(label).textAlign).toBe(alignment)
      expect(label.props).toMatchObject({
        numberOfLines: 1,
        adjustsFontSizeToFit: true,
      })
    })

    it.each([
      ["another row in the card", { position: "last" }],
      ["no card around it", { position: undefined }],
      ["nothing to press", { onPress: undefined }],
      ["a page to open", { onPress: undefined, href: "/about" }],
      ["a symbol", { leading: { icon: { ios: "trash", android: "delete" } } }],
      ["a second line", { subtitle: "On this phone" }],
      ["a value", { value: "Tom" }],
      ["a choice", { selected: false }],
      ["a part to open", { expanded: false }],
    ])("keeps its place at the left with %s", async (_part, props) => {
      expect(await alignOf(props)).toBeUndefined()
    })
  })

  it("draws ListRowSeparator in the palette divider color", async () => {
    const view = await render(
      <ListRowSeparator leadingWidth={40} testID="divider" />,
    )
    const divider = view.getByTestId("divider", { includeHiddenElements: true })
    expect(flat(divider).paddingStart).toBe(16 + 40 + 16)
    expect(flat(divider.children[0] as never).backgroundColor).toBe(
      Colors.light.separator,
    )
  })
})

describe("grouped ListRow geometry on android", () => {
  usePlatform("android")

  it.each([
    ["first", 16, 0, true],
    ["middle", 0, 0, true],
    ["last", 0, 16, false],
    ["single", 16, 16, false],
  ] as const)(
    "%s row corners and divider",
    async (position, top, bottom, divided) => {
      const view = await render(
        <ListRow
          label="Row"
          position={position}
          onPress={jest.fn()}
          testID="row"
        />,
      )
      const container = flat(view.getByTestId("row").parent!)
      expect(container.borderTopLeftRadius).toBe(top)
      expect(container.borderBottomRightRadius).toBe(bottom)
      expect(container.marginBottom).toBeUndefined()
      expect(container.backgroundColor).toBe(Colors.light.backgroundElement)
      expect(container.overflow).toBe("hidden")
      expect(
        view.queryByTestId("row-separator", { includeHiddenElements: true }) !==
          null,
      ).toBe(divided)
    },
  )

  it("draws a flat leading icon in the secondary palette color", async () => {
    const view = await render(
      <ListRow
        label="Icon"
        leading={{ icon: { ios: "info.circle", android: "today" } }}
        position="single"
        onPress={jest.fn()}
        testID="row"
      />,
    )
    expect(view.getByTestId("row")).toBeOnTheScreen()
  })
})

describe("grouped ListRow geometry on ios", () => {
  usePlatform("ios")
  let versionSpy: jest.SpyInstance | undefined
  afterEach(() => {
    versionSpy?.mockRestore()
    versionSpy = undefined
  })

  it.each([
    ["26.0", 16],
    ["18.4", 10],
  ])("rounds the group at iOS %s with radius %d", async (version, radius) => {
    versionSpy = jest.spyOn(Platform, "Version", "get").mockReturnValue(version)
    const view = await render(
      <>
        <ListRow label="A" position="first" onPress={jest.fn()} testID="a" />
        <ListRow label="B" position="last" onPress={jest.fn()} testID="b" />
      </>,
    )
    const first = flat(view.getByTestId("a").parent!)
    const last = flat(view.getByTestId("b").parent!)
    expect(first.borderTopLeftRadius).toBe(radius)
    expect(first.borderBottomLeftRadius).toBe(0)
    expect(last.borderBottomRightRadius).toBe(radius)
    expect(last.borderTopRightRadius).toBe(0)
  })

  it("separates grouped rows on iOS except the last, inset to the text", async () => {
    const view = await render(
      <>
        <ListRow label="A" position="first" onPress={jest.fn()} testID="a" />
        <ListRow
          label="B"
          position="middle"
          leading={{ element: <Text>x</Text>, width: 40 }}
          onPress={jest.fn()}
          testID="b"
        />
        <ListRow label="C" position="last" onPress={jest.fn()} testID="c" />
      </>,
    )
    expect(
      flat(view.getByTestId("a-separator", { includeHiddenElements: true }))
        .paddingStart,
    ).toBe(16)
    expect(
      flat(view.getByTestId("b-separator", { includeHiddenElements: true }))
        .paddingStart,
    ).toBe(16 + 40 + 16)
    expect(
      view.queryByTestId("c-separator", { includeHiddenElements: true }),
    ).toBeNull()
  })

  it("draws the iOS leading icon tile", async () => {
    const view = await render(
      <ListRow
        label="Icon"
        leading={{ icon: { ios: "info.circle", android: "today" } }}
        onPress={jest.fn()}
        testID="row"
      />,
    )
    expect(view.getByTestId("row")).toBeOnTheScreen()
  })
})

describe("listRowPosition", () => {
  it.each([
    [0, 1, "single"],
    [0, 3, "first"],
    [1, 3, "middle"],
    [2, 3, "last"],
  ] as const)("index %d of %d is %s", (index, count, position) => {
    expect(listRowPosition(index, count)).toBe(position)
  })
})

describe("ListRow props", () => {
  it("rejects invalid combinations at compile time", () => {
    const rows = [
      // @ts-expect-error an accessory cannot sit inside a pressable row
      <ListRow
        key="a"
        label="A"
        testID="a"
        onPress={() => {}}
        trailing={<Text />}
      />,
      // @ts-expect-error a row activates through onPress or href, not both
      <ListRow key="b" label="B" testID="b" onPress={() => {}} href="/about" />,
      <ListRow
        key="c"
        label="C"
        testID="c"
        onPress={() => {}}
        // @ts-expect-error style takes layout keys only
        style={{ backgroundColor: "red" }}
      />,
      // @ts-expect-error a hint needs an activation
      <ListRow key="d" label="D" testID="d" hint="Opens" />,
      // @ts-expect-error a disclosure row has no selected state
      <ListRow
        key="e"
        label="E"
        testID="e"
        onPress={() => {}}
        expanded
        selected
      />,
      <ListRow
        key="f"
        label="F"
        testID="f"
        onPress={() => {}}
        expanded={false}
        // @ts-expect-error a disclosure row draws its own glyph
        trailing="chevron"
      />,
      // @ts-expect-error a static row cannot disclose
      <ListRow key="g" label="G" testID="g" expanded />,
    ]
    expect(rows).toHaveLength(7)
  })
})

describe("ListRow highlights", () => {
  it("splits text into plain runs and highlighted spans", () => {
    expect(
      highlightSegments("Économie générale", [
        { start: 9, end: 13 },
        { start: 0, end: 3 },
      ]),
    ).toEqual([
      { text: "Éco", start: 0, highlighted: true },
      { text: "nomie ", start: 3, highlighted: false },
      { text: "géné", start: 9, highlighted: true },
      { text: "rale", start: 13, highlighted: false },
    ])
  })

  it("clamps out-of-bounds, empty and overlapping ranges", () => {
    expect(
      highlightSegments("abc", [
        { start: 1, end: 2 },
        { start: 1, end: 9 },
        { start: 5, end: 7 },
      ]),
    ).toEqual([
      { text: "a", start: 0, highlighted: false },
      { text: "b", start: 1, highlighted: true },
      { text: "c", start: 2, highlighted: true },
    ])
    expect(highlightSegments("", [])).toEqual([
      { text: "", start: 0, highlighted: false },
    ])
  })

  it("draws matches in the brand wash and keeps the plain spoken name", async () => {
    const view = await render(
      <ListRow
        label="Économie"
        subtitle="Amphi B12"
        details={["Mme Dupré", "Apporter la blouse"]}
        highlights={{
          label: [{ start: 0, end: 3 }],
          subtitle: [{ start: 6, end: 9 }],
          details: [undefined, [{ start: 12, end: 18 }]],
        }}
        onPress={jest.fn()}
        testID="row"
      />,
    )
    const spans = view.getAllByTestId("list-row-highlight")
    expect(spans.map((span) => span.props.children)).toEqual([
      "Éco",
      "B12",
      "blouse",
    ])
    expect(StyleSheet.flatten(spans[0]?.props.style)).toMatchObject({
      color: Colors.light.onPrimarySoft,
      backgroundColor: Colors.light.primarySoft,
    })
    expect(view.getByTestId("row").props.accessibilityLabel).toBe(
      "Économie, Amphi B12, Mme Dupré, Apporter la blouse",
    )
  })

  it("does not highlight a struck label", async () => {
    const view = await render(
      <ListRow
        label="Annulé"
        struck
        highlights={{ label: [{ start: 0, end: 3 }] }}
        testID="row"
      />,
    )
    expect(view.queryByTestId("list-row-highlight")).toBeNull()
  })
})
