import { Platform, type ViewStyle } from "react-native"

import {
  type PageSurface,
  usePageSurface,
} from "@/components/chrome/list-palette"
import type { ListRowPosition } from "@/design/list/list-row-position"
import { ListGeometry } from "@/theme"

const GLASS_IOS_MAJOR = 26

export const isGlass = () =>
  Number.parseInt(String(Platform.Version), 10) >= GLASS_IOS_MAJOR

// One inset-grouped card drawn from its rows: the first row rounds the top
// corners, the last the bottom ones, and the rows between stay square so the
// card reads as a single continuous surface split by inset dividers.
// iOS: a continuous squircle (iOS 26 glass), rounder in a sheet, or the 10pt
// pre-26 Form card. Android: the M3 16dp large shape.
export function groupedRadius(surface: PageSurface = "grouped"): number {
  if (Platform.OS !== "ios") return ListGeometry.android.groupedRadius
  const { groupedRadius: radius } =
    surface === "sheet" ? ListGeometry.ios.sheet : ListGeometry.ios
  return radius[isGlass() ? "glass" : "legacy"]
}

export function groupedShape(
  position: ListRowPosition,
  surface?: PageSurface,
): ViewStyle {
  const opensTop = position === "first" || position === "single"
  const closesBottom = position === "last" || position === "single"
  const radius = groupedRadius(surface)
  return {
    borderTopLeftRadius: opensTop ? radius : 0,
    borderTopRightRadius: opensTop ? radius : 0,
    borderBottomLeftRadius: closesBottom ? radius : 0,
    borderBottomRightRadius: closesBottom ? radius : 0,
    ...(Platform.OS === "ios" ? { borderCurve: "continuous" as const } : {}),
  }
}

export type RowGeometry = {
  surface: PageSurface
  rowMinHeight: number
  rowPaddingVertical: number
  // iOS 26 also stops a divider before the right edge of a card. Only the sheet
  // follows it: the cards of a page keep the line they already have.
  dividerInsetEnd: number
}

// The measures of a row on the page it sits on.
export function useRowGeometry(): RowGeometry {
  const surface = usePageSurface()
  if (Platform.OS !== "ios") {
    const { rowMinHeight, rowPaddingVertical } = ListGeometry.android
    return { surface, rowMinHeight, rowPaddingVertical, dividerInsetEnd: 0 }
  }
  const sheet = surface === "sheet"
  const { rowMinHeight, rowPaddingVertical } = sheet
    ? ListGeometry.ios.sheet
    : ListGeometry.ios
  return {
    surface,
    rowMinHeight,
    rowPaddingVertical,
    dividerInsetEnd: sheet && isGlass() ? ListGeometry.rowPaddingHorizontal : 0,
  }
}

// A divider closes every row except the card's last.
export function hasDividerBelow(position: ListRowPosition | undefined) {
  return position === "first" || position === "middle"
}
