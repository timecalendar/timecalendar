import { render, renderHook } from "@testing-library/react-native"
import type { ReactNode } from "react"
import { Platform, StyleSheet, Text, type ViewStyle } from "react-native"

import { type PageSurface, PageSurfaceContext } from "@/components/chrome"
import { usePlatform } from "@/test-support/platform"
import { Colors } from "@/theme"

import { groupedRadius, groupedShape, useRowGeometry } from "./grouped-shape"
import { ListCell } from "./list-cell"
import { ListRow } from "./list-row"
import { ListSection } from "./list-section"

let mockScheme: "light" | "dark" = "light"
jest.mock("@/hooks/use-color-scheme", () => ({
  useColorScheme: () => mockScheme,
}))
jest.mock("expo-router", () => ({ router: { push: jest.fn() } }))

const hidden = { includeHiddenElements: true } as const

function flat(node: { props: { style?: unknown } } | null): ViewStyle {
  return StyleSheet.flatten(node?.props.style as ViewStyle) ?? {}
}

function useIosVersion(version: string) {
  let override: jest.SpyInstance | undefined
  beforeEach(() => {
    override = jest.spyOn(Platform, "Version", "get").mockReturnValue(version)
  })
  afterEach(() => {
    override?.mockRestore()
    override = undefined
  })
}

afterEach(() => {
  mockScheme = "light"
})

const onSurface = (surface: PageSurface) =>
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <PageSurfaceContext.Provider value={surface}>
        {children}
      </PageSurfaceContext.Provider>
    )
  }

const renderCard = (surface: PageSurface) =>
  render(
    <ListSection>
      <ListCell testID="cell">
        <Text>Cell</Text>
      </ListCell>
      <ListRow label="Row" onPress={jest.fn()} testID="row" />
      <ListRow label="Static" testID="static" />
    </ListSection>,
    { wrapper: onSurface(surface) },
  )

// The numbers are written out: a page of today must not move when the measures
// of a sheet do.
describe.each([
  ["26.0", "plain", { radius: 16, minHeight: 44, padding: 12, end: 0 }],
  ["26.0", "grouped", { radius: 16, minHeight: 44, padding: 12, end: 0 }],
  ["26.0", "sheet", { radius: 26, minHeight: 52, padding: 8, end: 16 }],
  ["18.5", "grouped", { radius: 10, minHeight: 44, padding: 12, end: 0 }],
  ["18.5", "sheet", { radius: 10, minHeight: 52, padding: 8, end: 0 }],
] as const)("a card on iOS %s, %s surface", (version, surface, expected) => {
  usePlatform("ios")
  useIosVersion(version)

  it("measures its rows", async () => {
    const { result } = await renderHook(() => useRowGeometry(), {
      wrapper: onSurface(surface),
    })
    expect(result.current).toEqual({
      surface,
      rowMinHeight: expected.minHeight,
      rowPaddingVertical: expected.padding,
      dividerInsetEnd: expected.end,
    })
    expect(groupedRadius(surface)).toBe(expected.radius)
  })

  it("draws cells and rows with them", async () => {
    const view = await renderCard(surface)
    const measures = {
      minHeight: expected.minHeight,
      paddingVertical: expected.padding,
      paddingHorizontal: 16,
    }
    expect(flat(view.getByTestId("cell")).borderTopLeftRadius).toBe(
      expected.radius,
    )
    expect(
      flat(view.getByTestId("static").parent).borderBottomRightRadius,
    ).toBe(expected.radius)
    expect(flat(view.getByTestId("cell-content"))).toMatchObject(measures)
    expect(flat(view.getByTestId("row"))).toMatchObject(measures)
    expect(flat(view.getByTestId("static"))).toMatchObject(measures)
    for (const id of ["cell-separator", "row-separator"]) {
      const divider = flat(view.getByTestId(id, hidden))
      expect(divider.paddingStart).toBe(16)
      expect(divider.paddingEnd).toBe(expected.end || undefined)
    }
  })
})

describe("a card on Android", () => {
  usePlatform("android")

  it.each(["plain", "grouped", "sheet"] as const)(
    "keeps the same measures on a %s surface",
    async (surface) => {
      const { result } = await renderHook(() => useRowGeometry(), {
        wrapper: onSurface(surface),
      })
      expect(result.current).toEqual({
        surface,
        rowMinHeight: 48,
        rowPaddingVertical: 8,
        dividerInsetEnd: 0,
      })
      expect(groupedRadius(surface)).toBe(16)
    },
  )
})

describe("the default shape", () => {
  usePlatform("ios")

  it("is the one of a page, for the callers that name no surface", () => {
    expect(groupedRadius()).toBe(groupedRadius("grouped"))
    expect(groupedShape("single")).toEqual(groupedShape("single", "grouped"))
  })
})

describe.each(["light", "dark"] as const)("a sheet in %s", (scheme) => {
  usePlatform("ios")

  it("paints the card and the line in its own greys", async () => {
    mockScheme = scheme
    const colors = Colors[scheme]
    const view = await renderCard("sheet")
    expect(flat(view.getByTestId("cell")).backgroundColor).toBe(
      colors.surfaceSheet,
    )
    expect(flat(view.getByTestId("row").parent).backgroundColor).toBe(
      colors.surfaceSheet,
    )
    const line = view.getByTestId("cell-separator", hidden).children[0]
    if (line === undefined || typeof line === "string") {
      throw new Error("the divider draws no line")
    }
    expect(flat(line).backgroundColor).toBe(colors.separatorSheet)
  })
})
