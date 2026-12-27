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
          pressed: Colors[scheme].backgroundSelected,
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
        expect(result.current.divider).toBe(Colors[scheme].separator)
        expect(result.current.pressed).toBe(Colors[scheme].backgroundSelected)
      },
    )

    it.each(["light", "dark"] as const)(
      "paints a %s sheet in its own greys on iPhone, as a grouped page elsewhere",
      async (scheme) => {
        mockScheme = scheme
        const colors = Colors[scheme]

        const { result } = await renderHook(() => useListPalette(), {
          wrapper: onSurface("sheet"),
        })

        expect(result.current).toEqual({
          ...(platform === "ios"
            ? {
                canvas: colors.backgroundSheet,
                surface: colors.surfaceSheet,
                divider: colors.separatorSheet,
                pressed: colors.selectedSheet,
              }
            : {
                canvas: colors.backgroundGrouped,
                surface: colors.surfaceGrouped,
                divider: colors.separator,
                pressed: colors.backgroundSelected,
              }),
          text: colors.text,
          textSecondary: colors.textSecondary,
        })
      },
    )
  },
)
