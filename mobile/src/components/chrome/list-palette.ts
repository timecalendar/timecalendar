import { createContext, useContext } from "react"

import { useTheme } from "@/theme"

/**
 * The page a list sits on. `grouped` is the clean grouped hierarchy on both
 * platforms (a cool light-grey canvas carrying pure white cards in light mode,
 * true black carrying #1C1C1E cards in dark mode — avoiding tinted Material
 * surfaceContainer washes). `plain` is the white / black canvas of a non-list
 * page, where a card keeps the neutral `backgroundElement` fill so it stays
 * visible against the canvas.
 */
export type PageSurface = "grouped" | "plain"

export const PageSurfaceContext = createContext<PageSurface>("plain")

export function usePageSurface(): PageSurface {
  return useContext(PageSurfaceContext)
}

export type ListPalette = {
  /** The page canvas behind the cards. */
  canvas: string
  /** The card fill of a grouped row or cell. */
  surface: string
  /** The hairline between two rows of one card. */
  divider: string
  text: string
  textSecondary: string
}

export function useListPalette(): ListPalette {
  const theme = useTheme()
  const surface = usePageSurface()
  const grouped = surface === "grouped"
  return {
    canvas: grouped ? theme.backgroundGrouped : theme.background,
    surface: grouped ? theme.surfaceGrouped : theme.backgroundElement,
    divider: theme.separator,
    text: theme.text,
    textSecondary: theme.textSecondary,
  }
}
