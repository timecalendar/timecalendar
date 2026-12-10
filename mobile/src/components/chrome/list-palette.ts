import { getMaterialColors } from "@expo/ui/jetpack-compose"
import { createContext, useContext } from "react"
import { Platform } from "react-native"

import { useColorScheme } from "@/hooks/use-color-scheme"
import { useTheme } from "@/theme"

/**
 * The page a list sits on. `grouped` is the iOS inset-grouped hierarchy (a
 * grey canvas carrying white cards, black carrying #1C1C1E in dark — what the
 * SwiftUI Form in Settings draws). `plain` is the white / black canvas of a
 * non-list page, where a card keeps the `backgroundElement` fill so it stays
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

type MaterialListColors = Omit<ListPalette, "canvas">

// getMaterialColors is a synchronous native call; a long list must not repeat it
// per row.
const materialPalettes = new Map<string, MaterialListColors>()

function materialPalette(
  scheme: "light" | "dark",
  seed: string,
): MaterialListColors {
  const key = `${scheme}:${seed}`
  const cached = materialPalettes.get(key)
  if (cached) return cached
  const colors = getMaterialColors({ scheme, seedColor: seed })
  const palette = {
    surface: colors.surfaceContainer,
    divider: colors.outlineVariant,
    text: colors.onSurface,
    textSecondary: colors.onSurfaceVariant,
  }
  materialPalettes.set(key, palette)
  return palette
}

export function useListPalette(): ListPalette {
  const theme = useTheme()
  const surface = usePageSurface()
  const scheme = useColorScheme() === "dark" ? "dark" : "light"
  if (Platform.OS === "android") {
    // The canvas stays the theme background on Android: the root stack paints
    // its header with it, and an M3 `surface` canvas would draw a seam under a
    // dark header. The M3 surfaceContainer card reads on either canvas.
    return {
      canvas: theme.background,
      ...materialPalette(scheme, theme.primary),
    }
  }
  const grouped = surface === "grouped"
  return {
    canvas: grouped ? theme.backgroundGrouped : theme.background,
    surface: grouped ? theme.surfaceGrouped : theme.backgroundElement,
    divider: theme.separator,
    text: theme.text,
    textSecondary: theme.textSecondary,
  }
}
