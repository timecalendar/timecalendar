export const AA_TEXT = 4.5
export const AA_NON_TEXT = 3

type Rgb = [number, number, number]

const HEX = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i

export const parseHex = (hex: string): Rgb | null => {
  const match = HEX.exec(hex.trim())
  if (!match?.[1]) return null
  const digits =
    match[1].length === 3 ? match[1].replace(/./g, "$&$&") : match[1]
  return [0, 2, 4].map((start) =>
    parseInt(digits.slice(start, start + 2), 16),
  ) as Rgb
}

const toRgb = (hex: string): Rgb => {
  const rgb = parseHex(hex)
  if (!rgb) throw new Error(`Not a hex colour: ${hex}`)
  return rgb
}

export const toHex = ([r, g, b]: Rgb) =>
  `#${[r, g, b]
    .map((channel) => Math.round(channel).toString(16).padStart(2, "0"))
    .join("")}`.toUpperCase()

export const mix = (from: string, to: string, amount: number) => {
  const a = toRgb(from)
  const b = toRgb(to)
  return toHex([0, 1, 2].map((i) => a[i]! + (b[i]! - a[i]!) * amount) as Rgb)
}

const linear = (channel: number) => {
  const value = channel / 255
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
}

export const luminance = (hex: string) => {
  const [r, g, b] = toRgb(hex).map(linear) as Rgb
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

export const contrastRatio = (a: string, b: string) => {
  const [darker, lighter] = [luminance(a), luminance(b)].sort((x, y) => x - y)
  return (lighter! + 0.05) / (darker! + 0.05)
}

export const minContrast = (color: string, backgrounds: string[]) =>
  Math.min(...backgrounds.map((background) => contrastRatio(color, background)))
