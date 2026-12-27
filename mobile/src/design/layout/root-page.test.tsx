import { fireEvent, render } from "@testing-library/react-native"
import { HeaderHeightContext } from "expo-router/react-navigation"
import { Platform, StyleSheet, View } from "react-native"

import { FloatingTabBarContext } from "@/components/chrome/floating-tab-bar-context"
import { useColorScheme } from "@/hooks/use-color-scheme"
import { Colors, resolveResponsiveLayout, Spacing } from "@/theme"

import { headerScrollProps } from "./header-scroll-props"
import { PageIntro, RootPage } from "./root-page"

jest.mock("@/hooks/use-color-scheme", () => ({
  useColorScheme: jest.fn(),
}))

const mockUseColorScheme = useColorScheme as jest.MockedFunction<
  typeof useColorScheme
>

beforeEach(() => mockUseColorScheme.mockReturnValue("light"))

describe("RootPage", () => {
  it.each([
    [390, "readable" as const],
    [834, "standard" as const],
  ])(
    "measures a %ipx %s lane without adding a scroller",
    async (width, lane) => {
      const view = await render(
        <RootPage testID="page" lane={lane}>
          <View testID="content" />
        </RootPage>,
      )

      await fireEvent(view.getByTestId("page"), "layout", {
        nativeEvent: { layout: { width, height: 0, x: 0, y: 0 } },
      })
      const metrics = resolveResponsiveLayout(width, lane)
      expect(
        StyleSheet.flatten(view.getByTestId("page-lane").props.style),
      ).toMatchObject({
        maxWidth: (metrics.maxContentWidth ?? 0) + 2 * metrics.gutter,
        paddingHorizontal: metrics.gutter,
        paddingTop: Spacing.four,
      })
      expect(
        StyleSheet.flatten(view.getByTestId("page").props.style).paddingTop ??
          0,
      ).toBe(0)
      expect(
        view.container.queryAll(
          (node) => node.props.keyboardShouldPersistTaps !== undefined,
        ),
      ).toHaveLength(0)
    },
  )

  it("lets a virtualized owner consume the measured lane directly", async () => {
    const view = await render(
      <RootPage testID="page">
        {({ laneStyle }) => <View testID="list-owner" style={laneStyle} />}
      </RootPage>,
    )
    expect(view.queryByTestId("page-lane")).toBeNull()
    expect(view.getByTestId("list-owner")).toBeTruthy()
    expect(
      StyleSheet.flatten(view.getByTestId("page").props.style).paddingTop ?? 0,
    ).toBe(0)
  })

  it.each([
    ["light" as const, Colors.light.background],
    ["dark" as const, Colors.dark.background],
  ])("uses the %s theme surface", async (scheme, backgroundColor) => {
    mockUseColorScheme.mockReturnValue(scheme)
    const view = await render(
      <RootPage testID="page">
        <View />
      </RootPage>,
    )
    expect(
      StyleSheet.flatten(view.getByTestId("page").props.style),
    ).toMatchObject({ backgroundColor })
  })
})

describe("RootPage under a transparent header", () => {
  const renderUnderHeader = (scrollsUnderHeader: boolean) =>
    render(
      <HeaderHeightContext.Provider value={100}>
        <RootPage testID="page" scrollsUnderHeader={scrollsUnderHeader}>
          <View />
        </RootPage>
      </HeaderHeightContext.Provider>,
    )
  const paddingTop = (view: Awaited<ReturnType<typeof renderUnderHeader>>) =>
    StyleSheet.flatten(view.getByTestId("page").props.style).paddingTop

  it("pads a non-scrolling page below the iOS header", async () => {
    expect(Platform.OS).toBe("ios")
    expect(paddingTop(await renderUnderHeader(false))).toBe(100)
  })

  it("leaves a self-insetting scroll page flush under the header", async () => {
    expect(paddingTop(await renderUnderHeader(true))).toBeUndefined()
  })
})

describe("headerScrollProps", () => {
  it("insets and bounces a scroller that fills in under the header", () => {
    expect(headerScrollProps(true)).toEqual({
      contentInsetAdjustmentBehavior: "automatic",
      alwaysBounceVertical: true,
    })
  })

  it("keeps an empty-state scroller still below the padded header", () => {
    expect(headerScrollProps(false)).toEqual({
      contentInsetAdjustmentBehavior: "never",
      alwaysBounceVertical: false,
    })
  })
})

describe("PageIntro", () => {
  it("supports caption-only native-title composition", async () => {
    const view = await render(<PageIntro caption="Supporting context" />)
    expect(view.getByText("Supporting context")).toBeTruthy()
    expect(view.queryByRole("header")).toBeNull()
  })

  it("takes no heading", async () => {
    const view = await render(
      // @ts-expect-error the native title is the route heading
      <PageIntro title="Heading" caption="Supporting context" />,
    )
    expect(view.queryByRole("header")).toBeNull()
    expect(view.queryByText("Heading")).toBeNull()
  })
})

describe("RootPage surface", () => {
  it.each([
    ["light", "plain", Colors.light.background],
    ["light", "grouped", Colors.light.backgroundGrouped],
    ["dark", "grouped", Colors.dark.backgroundGrouped],
    ["light", "sheet", Colors.light.backgroundSheet],
    ["dark", "sheet", Colors.dark.backgroundSheet],
  ] as const)(
    "paints the %s %s canvas",
    async (scheme, surface, background) => {
      mockUseColorScheme.mockReturnValue(scheme)
      const view = await render(
        <RootPage testID="page" surface={surface}>
          <View />
        </RootPage>,
      )
      expect(
        StyleSheet.flatten(view.getByTestId("page").props.style)
          .backgroundColor,
      ).toBe(background)
    },
  )

  it("runs to the bottom of the screen under Android's floating tab bar", async () => {
    const edges = async (cover: number) => {
      const view = await render(
        <FloatingTabBarContext value={{ cover, onReselect: () => () => {} }}>
          <RootPage testID="page">
            <View />
          </RootPage>
        </FloatingTabBarContext>,
      )
      const { edges: kept } = view.getByTestId("page").props
      await view.unmount()
      return kept
    }
    expect(await edges(98)).toMatchObject({ bottom: "off" })
    expect(await edges(0)).toMatchObject({ bottom: "additive" })
  })
})
