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

function onSurface(surface: PageSurface) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return createElement(
      PageSurfaceContext.Provider,
      { value: surface },
      children,
    )
  }
}

describe.each(["ios", "android"] as const)(
  "useListPalette on %s",
  (platform) => {
    usePlatform(platform)

    it.each(["light", "dark"] as const)(
      "paints %s grouped cards on the neutral grouped canvas",
      async (scheme) => {
        mockScheme = scheme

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
  },
)
