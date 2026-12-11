export const BRAND_COLOR = "#e91e63"
export const BRAND_COLOR_DARK = "#c2185b"

/**
 * Accepts `#rgb`, `#rrggbb` and `#rrggbbaa` (the alpha is dropped) and returns
 * a lowercase `#rrggbb`. Anything else — including values that could smuggle
 * extra CSS through an inline style — falls back to `fallback`.
 */
export function normalizeHexColor(
  value: unknown,
  fallback: string = BRAND_COLOR,
): string {
  if (typeof value !== "string") return fallback
  const hex = value.trim().toLowerCase()
  const short = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/.exec(hex)
  if (short)
    return `#${short[1]}${short[1]}${short[2]}${short[2]}${short[3]}${short[3]}`
  const long = /^#([0-9a-f]{6})(?:[0-9a-f]{2})?$/.exec(hex)
  return long ? `#${long[1]}` : fallback
}

function channels(hex: string): [number, number, number] {
  const value = Number.parseInt(hex.slice(1), 16)
  return [(value >> 16) & 0xff, (value >> 8) & 0xff, value & 0xff]
}

/** `rgba()` of a normalized `#rrggbb` color. */
export function withAlpha(hex: string, alpha: number): string {
  const [r, g, b] = channels(hex)
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}

/** Mixes `hex` towards black by `amount` (0–1), for legible text on a tint. */
export function darken(hex: string, amount: number): string {
  const [r, g, b] = channels(hex).map((channel) =>
    Math.round(channel * (1 - amount)),
  )
  return `#${[r, g, b].map((channel) => channel.toString(16).padStart(2, "0")).join("")}`
}
