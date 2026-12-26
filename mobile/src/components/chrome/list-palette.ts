import { createContext, useContext } from "react"
import { Platform } from "react-native"

import { useTheme } from "@/theme"

/**
 * The page a list sits on. `grouped` is the clean grouped hierarchy on both
 * platforms (a cool light-grey canvas carrying pure white cards in light mode,
 * true black carrying #1C1C1E cards in dark mode — avoiding tinted Material
 * surfaceContainer washes). `plain` is the white / black canvas of a non-list
 * page, where a card keeps the neutral `backgroundElement` fill so it stays
 * visible against the canvas. `sheet` is the grouped hierarchy of a form that an
 * iPhone shows in a sheet: in dark the system lifts the sheet above the page
 * behind it, and in both themes the rows are taller and the cards rounder
 * (`ListGeometry.ios.sheet`). Android has no such surface and draws `grouped`.
 */
export type PageSurface = "grouped" | "plain" | "sheet"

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
  /** The fill of a row while a finger presses it, on iPhone. */
  pressed: string
  text: string
  textSecondary: string
}

export function useListPalette(): ListPalette {
  const theme = useTheme()
  const surface = usePageSurface()
  if (surface === "sheet" && Platform.OS === "ios") {
    return {
      canvas: theme.backgroundSheet,
      surface: theme.surfaceSheet,
      divider: theme.separatorSheet,
      pressed: theme.selectedSheet,
      text: theme.text,
      textSecondary: theme.textSecondary,
    }
  }
  const grouped = surface !== "plain"
  return {
    canvas: grouped ? theme.backgroundGrouped : theme.background,
    surface: grouped ? theme.surfaceGrouped : theme.backgroundElement,
    divider: theme.separator,
    pressed: theme.backgroundSelected,
    text: theme.text,
    textSecondary: theme.textSecondary,
  }
}
