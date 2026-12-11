import type { CSSProperties } from "react"
import { darken, withAlpha } from "@/modules/public-calendar/helpers/colors.ts"

/** Tinted card with a full-color left accent stripe, like the native app. */
export function eventCardStyle(color: string): CSSProperties {
  return {
    backgroundColor: withAlpha(color, 0.13),
    borderLeftColor: color,
    color: darken(color, 0.55),
  }
}

export function eventPillStyle(color: string): CSSProperties {
  return {
    backgroundColor: withAlpha(color, 0.16),
    color: darken(color, 0.45),
  }
}
