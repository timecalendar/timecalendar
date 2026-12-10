import { render } from "@testing-library/react-native"

import { usePlatform } from "@/test-support/platform"
import { Colors } from "@/theme"

import { NativeListHeader } from "./native-list-header"

jest.mock("@/hooks/use-color-scheme", () => ({
  useColorScheme: () => "dark",
}))

describe("NativeListHeader on iOS", () => {
  usePlatform("ios")

  it("sets native SwiftUI text styles, a heading, and a brand pill", async () => {
    const view = await render(
      <NativeListHeader
        title="TimeCalendar"
        tagline="Tagline"
        detail="Detail"
        caption="Version 4"
        testID="header"
        captionTestID="caption"
      />,
    )
    // Only the bitmap icon is hosted; every line of copy is SwiftUI Text.
    expect(view.getAllByTestId("swiftui-rn-host")).toHaveLength(1)
    const title = view.getByRole("header", { name: "TimeCalendar" })
    expect(title.props.testID).toBe("header")
    expect(view.getByText("Tagline")).toBeOnTheScreen()
    expect(view.getByText("Detail").props.foreground).toBe(
      Colors.dark.textSecondary,
    )
    const caption = view.getByTestId("caption")
    expect(caption.props.accessibilityLabel).toBe("Version 4")
    expect(caption.props.foreground).toBe(Colors.dark.onPrimarySoft)
  })

  it("omits the optional detail and caption", async () => {
    const view = await render(
      <NativeListHeader
        title="TimeCalendar"
        tagline="Tagline"
        testID="header"
      />,
    )
    expect(view.queryByText("Detail")).toBeNull()
    expect(view.queryByTestId("caption")).toBeNull()
  })
})

describe("NativeListHeader on Android", () => {
  usePlatform("android")

  it("sets Material 3 typography and a TalkBack heading", async () => {
    const view = await render(
      <NativeListHeader
        title="TimeCalendar"
        tagline="Tagline"
        detail="Detail"
        caption="Version 4"
        testID="header"
        captionTestID="caption"
      />,
    )
    expect(view.getAllByTestId("compose-rn-host")).toHaveLength(1)
    const title = view.getByRole("header", { name: "TimeCalendar" })
    expect(title.props.typography).toBe("headlineSmall")
    expect(view.getByText("Tagline").props.typography).toBe("bodyLarge")
    expect(view.getByText("Detail").props.typography).toBe("bodyMedium")
    expect(view.getByTestId("caption")).toHaveTextContent("Version 4")
  })

  it("omits the optional detail and caption", async () => {
    const view = await render(
      <NativeListHeader
        title="TimeCalendar"
        tagline="Tagline"
        testID="header"
      />,
    )
    expect(view.queryByText("Detail")).toBeNull()
    expect(view.queryByTestId("caption")).toBeNull()
  })
})
