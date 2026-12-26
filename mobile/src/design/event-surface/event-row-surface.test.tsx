import { render, screen } from "@testing-library/react-native"
import { StyleSheet, Text } from "react-native"

import { useColorScheme } from "@/hooks/use-color-scheme"
import { useIncreasedContrast } from "@/hooks/use-increased-contrast"
import { Radii, resolveEventAppearance } from "@/theme"

import {
  EVENT_ACCENT_BAR_WIDTH,
  EventAccentBar,
  EventRowSurface,
} from "./event-row-surface"
import { useEventSurfaceAppearance } from "./event-surface-context"

jest.mock("@/hooks/use-color-scheme", () => ({
  useColorScheme: jest.fn(),
}))
jest.mock("@/hooks/use-increased-contrast", () => ({
  useIncreasedContrast: jest.fn(),
}))

const mockUseColorScheme = useColorScheme as jest.MockedFunction<
  typeof useColorScheme
>
const mockUseIncreasedContrast = useIncreasedContrast as jest.MockedFunction<
  typeof useIncreasedContrast
>

const BLUE = "#1E88E5"

beforeEach(() => {
  mockUseColorScheme.mockReturnValue("light")
  mockUseIncreasedContrast.mockReturnValue(false)
})

function appearance(scheme: "light" | "dark" = "light") {
  return resolveEventAppearance({
    color: BLUE,
    scheme,
    increasedContrast: false,
  })
}

function SurfaceProbe() {
  const surface = useEventSurfaceAppearance()
  return <Text testID="probe">{surface?.foreground ?? "none"}</Text>
}

describe("EventRowSurface", () => {
  it("keeps an untinted row on the canvas and its text on the theme", async () => {
    await render(
      <EventRowSurface eventColor={BLUE} testID="row">
        <SurfaceProbe />
      </EventRowSurface>,
    )
    const style = StyleSheet.flatten(screen.getByTestId("row").props.style)
    expect(style.backgroundColor).toBeUndefined()
    expect(style).toMatchObject({
      borderRadius: Radii.large,
      borderCurve: "continuous",
      overflow: "hidden",
    })
    expect(screen.getByTestId("probe")).toHaveTextContent("none")
  })

  it("tints the row in focus and hands its text the tuned foreground", async () => {
    mockUseColorScheme.mockReturnValue("dark")
    await render(
      <EventRowSurface eventColor={BLUE} tinted testID="row">
        <SurfaceProbe />
      </EventRowSurface>,
    )
    expect(
      StyleSheet.flatten(screen.getByTestId("row").props.style).backgroundColor,
    ).toBe(appearance("dark").surface)
    expect(screen.getByTestId("probe")).toHaveTextContent(
      appearance("dark").foreground,
    )
  })
})

describe("EventAccentBar", () => {
  it("draws the course accent, muted for a canceled event", async () => {
    await render(
      <EventRowSurface eventColor={BLUE}>
        <EventAccentBar testID="bar" />
        <EventAccentBar testID="muted" muted />
      </EventRowSurface>,
    )
    const bar = StyleSheet.flatten(
      screen.getByTestId("bar", { includeHiddenElements: true }).props.style,
    )
    expect(bar).toMatchObject({
      width: EVENT_ACCENT_BAR_WIDTH,
      backgroundColor: appearance().accent,
    })
    expect(bar.opacity).toBeUndefined()
    expect(
      StyleSheet.flatten(
        screen.getByTestId("muted", { includeHiddenElements: true }).props
          .style,
      ).opacity,
    ).toBe(0.3)
    expect(
      screen.getByTestId("bar", { includeHiddenElements: true }).props
        .importantForAccessibility,
    ).toBe("no-hide-descendants")
  })

  it("is twice as wide beside whole cards", async () => {
    await render(
      <EventRowSurface eventColor={BLUE}>
        <EventAccentBar testID="bar" size="large" />
      </EventRowSurface>,
    )
    expect(
      screen.getByTestId("bar", { includeHiddenElements: true }),
    ).toHaveStyle({ width: 6, backgroundColor: appearance().accent })
  })

  it("fills the elapsed share of an event in progress, clamped to the bar", async () => {
    const view = await render(
      <EventRowSurface eventColor={BLUE}>
        <EventAccentBar testID="bar" progress={0.4} />
      </EventRowSurface>,
    )
    const fill = () =>
      StyleSheet.flatten(
        screen.getByTestId("bar-fill", { includeHiddenElements: true }).props
          .style,
      )
    expect(fill()).toMatchObject({
      height: "40%",
      backgroundColor: appearance().accent,
    })
    await view.rerender(
      <EventRowSurface eventColor={BLUE}>
        <EventAccentBar testID="bar" progress={1.7} />
      </EventRowSurface>,
    )
    expect(fill().height).toBe("100%")
  })

  it("draws a personal event's bar hollow, the accent as its border", async () => {
    await render(
      <EventRowSurface eventColor={BLUE}>
        <EventAccentBar testID="outline" variant="outline" />
        <EventAccentBar testID="muted" variant="outline" muted />
      </EventRowSurface>,
    )
    const outline = StyleSheet.flatten(
      screen.getByTestId("outline", { includeHiddenElements: true }).props
        .style,
    )
    expect(outline).toMatchObject({
      width: EVENT_ACCENT_BAR_WIDTH,
      borderWidth: 1,
      borderColor: appearance().accent,
    })
    expect(outline.backgroundColor).toBeUndefined()
    expect(
      StyleSheet.flatten(
        screen.getByTestId("muted", { includeHiddenElements: true }).props
          .style,
      ).opacity,
    ).toBe(0.3)
  })

  it("fills a hollow bar's elapsed share and leaves the rest empty", async () => {
    await render(
      <EventRowSurface eventColor={BLUE}>
        <EventAccentBar testID="bar" variant="outline" progress={0.25} />
      </EventRowSurface>,
    )
    const bar = screen.getByTestId("bar", { includeHiddenElements: true })
    expect(StyleSheet.flatten(bar.props.style)).toMatchObject({
      borderWidth: 1,
      borderColor: appearance().accent,
    })
    // Only the fill: no muted track behind it.
    expect(bar.children).toHaveLength(1)
    expect(
      StyleSheet.flatten(
        screen.getByTestId("bar-fill", { includeHiddenElements: true }).props
          .style,
      ),
    ).toMatchObject({ height: "25%", backgroundColor: appearance().accent })
  })

  it("requires an EventRowSurface", async () => {
    jest.spyOn(console, "error").mockImplementation(() => undefined)
    await expect(render(<EventAccentBar />)).rejects.toThrow(
      "EventAccentBar must be rendered inside an EventRowSurface",
    )
  })
})
