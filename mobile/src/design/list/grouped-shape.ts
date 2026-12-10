import { Platform, type ViewStyle } from "react-native"

import type { ListRowPosition } from "@/design/list/list-row-position"
import { ListGeometry } from "@/theme"

const GLASS_IOS_MAJOR = 26

// One inset-grouped card drawn from its rows: the first row rounds the top
// corners, the last the bottom ones, and the rows between stay square so the
// card reads as a single continuous surface split by inset dividers.
// iOS: 24pt continuous squircle (iOS 26 glass) or the 10pt pre-26 Form card.
// Android: the M3 28dp large shape.
export function groupedRadius(): number {
  if (Platform.OS !== "ios") return ListGeometry.android.groupedRadius
  const glass = Number.parseInt(String(Platform.Version), 10) >= GLASS_IOS_MAJOR
  return ListGeometry.ios.groupedRadius[glass ? "glass" : "legacy"]
}

export function groupedShape(position: ListRowPosition): ViewStyle {
  const opensTop = position === "first" || position === "single"
  const closesBottom = position === "last" || position === "single"
  const radius = groupedRadius()
  return {
    borderTopLeftRadius: opensTop ? radius : 0,
    borderTopRightRadius: opensTop ? radius : 0,
    borderBottomLeftRadius: closesBottom ? radius : 0,
    borderBottomRightRadius: closesBottom ? radius : 0,
    ...(Platform.OS === "ios" ? { borderCurve: "continuous" as const } : {}),
  }
}

// A divider closes every row except the card's last.
export function hasDividerBelow(position: ListRowPosition | undefined) {
  return position === "first" || position === "middle"
}
