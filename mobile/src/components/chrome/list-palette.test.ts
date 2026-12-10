import { getMaterialColors } from "@expo/ui/jetpack-compose"
import { renderHook } from "@testing-library/react-native"
import { createElement, type ReactNode } from "react"

import { usePlatform } from "@/test-support/platform"
import { Colors } from "@/theme"

import {
  type PageSurface,
  PageSurfaceContext,
  useListPalette,
} from "./list-palette"

let mockScheme: "light" | "dark" = "light"
jest.mock("@/hooks/use-color-scheme", () => ({
  useColorScheme: () => mockScheme,
}))
afterEach(() => {
  mockScheme = "light"
})

const materialColors = jest.mocked(getMaterialColors)

function onSurface(surface: PageSurface) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return createElement(
      PageSurfaceContext.Provider,
      { value: surface },
      children,
    )
  }
}

describe("useListPalette on ios", () => {
  usePlatform("ios")

  it.each(["light", "dark"] as const)(
    "paints %s grouped cards on the grouped canvas",
    async (scheme) => {
      mockScheme = scheme
      materialColors.mockClear()

      const { result } = await renderHook(() => useListPalette(), {
        wrapper: onSurface("grouped"),
      })

      expect(result.current).toEqual({
        canvas: Colors[scheme].backgroundGrouped,
        surface: Colors[scheme].surfaceGrouped,
        divider: Colors[scheme].separator,
        text: Colors[scheme].text,
        textSecondary: Colors[scheme].textSecondary,
      })
      expect(materialColors).not.toHaveBeenCalled()
    },
  )

  it.each(["light", "dark"] as const)(
    "keeps the %s element fill on a plain page so cards stay visible",
    async (scheme) => {
      mockScheme = scheme

      const { result } = await renderHook(() => useListPalette())

      expect(result.current.canvas).toBe(Colors[scheme].background)
      expect(result.current.surface).toBe(Colors[scheme].backgroundElement)
    },
  )
})

describe("useListPalette on android", () => {
  usePlatform("android")

  it("derives the seeded Material palette once per scheme and seed", async () => {
    materialColors.mockClear()

    const { result, rerender } = await renderHook(() => useListPalette(), {
      wrapper: onSurface("grouped"),
    })
    await rerender({})

    expect(result.current).toEqual({
      canvas: Colors.light.background,
      surface: "#surfaceContainer",
      divider: "#outlineVariant",
      text: "#onSurface",
      textSecondary: "#onSurfaceVariant",
    })
    expect(materialColors).toHaveBeenCalledTimes(1)
    expect(materialColors).toHaveBeenLastCalledWith({
      scheme: "light",
      seedColor: Colors.light.primary,
    })

    mockScheme = "dark"
    await rerender({})
    await renderHook(() => useListPalette())

    expect(materialColors).toHaveBeenCalledTimes(2)
    expect(materialColors).toHaveBeenLastCalledWith({
      scheme: "dark",
      seedColor: Colors.dark.primary,
    })
  })
})
