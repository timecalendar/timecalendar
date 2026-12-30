import { contrastRatio } from "@/theme/contrast"
import { Colors } from "@/theme/tokens"

export const EventFallbackColor = "#64748B"

export type EventAppearanceScheme = "light" | "dark"

/**
 * The canvas each scheme's calendar tiles sit on: crisp white in light mode and
 * deep obsidian (`calendarCanvas`, #0B0C0F) in dark mode so jewel-toned tiles
 * hold full chroma without washing out toward white.
 */
export const EventCanvas: Readonly<Record<EventAppearanceScheme, string>> =
  Object.freeze({
    light: Colors.light.calendarCanvas.toUpperCase(),
    dark: Colors.dark.calendarCanvas.toUpperCase(),
  })

/** Minimum luminance separation between a dark-mode tile and its canvas. */
export const DARK_SURFACE_SEPARATION = 1.35

/**
 * Minimum luminance separation between a light-mode tile and the iOS grouped
 * canvas (`backgroundGrouped`, #F2F2F7), so tiles and unboxed tag pills stay
 * visibly distinct on both grouped screens (Home, Event Details) and white
 * canvases (Calendar grid, Agenda).
 */
export const LIGHT_SURFACE_SEPARATION = 1.15

export interface EventAppearance {
  source: string
  surface: string
  foreground: string
  secondaryForeground: string
  accent: string
  border: string
  outline: string
  increasedContrast: boolean
}

type Rgb = readonly [number, number, number]
type Oklch = readonly [number, number, number]

const BLACK: Rgb = [0, 0, 0]
const WHITE: Rgb = [255, 255, 255]
const OPAQUE_HEX_RE = /^#[0-9A-F]{6}$/i
const MAX_CACHE_ENTRIES = 512

const appearanceCache = new Map<string, Readonly<EventAppearance>>()
const inkCache = new Map<string, string>()

function setBounded<V>(cache: Map<string, V>, key: string, value: V): V {
  if (cache.size >= MAX_CACHE_ENTRIES) {
    const oldest = cache.keys().next().value
    if (oldest !== undefined) cache.delete(oldest)
  }
  cache.set(key, value)
  return value
}

function normalizeOpaqueHex(value: unknown, fallback: string): string {
  return typeof value === "string" && OPAQUE_HEX_RE.test(value)
    ? value.toUpperCase()
    : fallback
}

function parseOpaqueHex(value: unknown): Rgb | undefined {
  if (typeof value !== "string" || !OPAQUE_HEX_RE.test(value)) return undefined
  return [
    Number.parseInt(value.slice(1, 3), 16),
    Number.parseInt(value.slice(3, 5), 16),
    Number.parseInt(value.slice(5, 7), 16),
  ]
}

const FALLBACK_RGB = parseOpaqueHex(EventFallbackColor)!
const CANVAS_RGB: Record<EventAppearanceScheme, Rgb> = {
  light: parseOpaqueHex(EventCanvas.light)!,
  dark: parseOpaqueHex(EventCanvas.dark)!,
}
const DARK_GROUPED_RGB = parseOpaqueHex(Colors.dark.surfaceGrouped)!
const LIGHT_GROUPED_RGB = parseOpaqueHex(Colors.light.backgroundGrouped)!

/**
 * Additional surfaces a tile's stripe must separate from at ≥ 3:1 (WCAG 1.4.11)
 * beyond its primary `EventCanvas`: grouped/element light surfaces and pure-black
 * / grouped dark surfaces (Home, Agenda, Event Details).
 */
const ACCENT_SECONDARY_BACKDROPS: Record<
  EventAppearanceScheme,
  readonly Rgb[]
> = {
  light: [LIGHT_GROUPED_RGB, parseOpaqueHex(Colors.light.backgroundElement)!],
  dark: [BLACK, DARK_GROUPED_RGB],
}

function rgbToHex(rgb: Rgb): string {
  return `#${rgb
    .map((channel) =>
      Math.round(Math.max(0, Math.min(255, channel)))
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`.toUpperCase()
}

function rgbContrast(left: Rgb, right: Rgb): number {
  return contrastRatio(rgbToHex(left), rgbToHex(right))
}

function srgbToLinear(channel: number): number {
  const normalized = channel / 255
  return normalized <= 0.04045
    ? normalized / 12.92
    : ((normalized + 0.055) / 1.055) ** 2.4
}

function linearToSrgb(channel: number): number {
  const clamped = Math.max(0, Math.min(1, channel))
  const encoded =
    clamped <= 0.0031308
      ? 12.92 * clamped
      : 1.055 * clamped ** (1 / 2.4) - 0.055
  return Math.round(encoded * 255)
}

function rgbToOklch(rgb: Rgb): Oklch {
  const r = srgbToLinear(rgb[0])
  const g = srgbToLinear(rgb[1])
  const b = srgbToLinear(rgb[2])
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  const lightness = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s
  const bAxis = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s
  return [
    lightness,
    Math.hypot(a, bAxis),
    ((Math.atan2(bAxis, a) * 180) / Math.PI + 360) % 360,
  ]
}

function oklchToLinearRgb(lightness: number, chroma: number, hue: number): Rgb {
  const radians = (hue * Math.PI) / 180
  const a = chroma * Math.cos(radians)
  const b = chroma * Math.sin(radians)
  const lPrime = lightness + 0.3963377774 * a + 0.2158037573 * b
  const mPrime = lightness - 0.1055613458 * a - 0.0638541728 * b
  const sPrime = lightness - 0.0894841775 * a - 1.291485548 * b
  const l = lPrime * lPrime * lPrime
  const m = mPrime * mPrime * mPrime
  const s = sPrime * sPrime * sPrime
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ]
}

function inSrgbGamut(linear: Rgb): boolean {
  return (
    linear[0] >= -1e-6 &&
    linear[0] <= 1 + 1e-6 &&
    linear[1] >= -1e-6 &&
    linear[1] <= 1 + 1e-6 &&
    linear[2] >= -1e-6 &&
    linear[2] <= 1 + 1e-6
  )
}

/** Converts OKLCH to sRGB, binary-searching chroma to preserve exact lightness and hue. */
function oklchToRgb(lightness: number, chroma: number, hue: number): Rgb {
  const clampedL = Math.max(0, Math.min(1, lightness))
  const clampedC = Math.max(0, chroma)
  let linear = oklchToLinearRgb(clampedL, clampedC, hue)
  if (!inSrgbGamut(linear)) {
    let low = 0
    let high = clampedC
    for (let iteration = 0; iteration < 16; iteration += 1) {
      const mid = (low + high) / 2
      if (inSrgbGamut(oklchToLinearRgb(clampedL, mid, hue))) low = mid
      else high = mid
    }
    linear = oklchToLinearRgb(clampedL, low, hue)
  }
  return [
    linearToSrgb(linear[0]),
    linearToSrgb(linear[1]),
    linearToSrgb(linear[2]),
  ]
}

/** Adjusts OKLCH lightness in 0.02 steps toward white (+1) or black (-1) until `done` holds. */
function tuneLightness(
  lightness: number,
  chroma: number,
  hue: number,
  direction: -1 | 1,
  done: (candidate: Rgb) => boolean,
): Rgb {
  let current = lightness
  let candidate = oklchToRgb(current, chroma, hue)
  for (let step = 0; !done(candidate) && step < 50; step += 1) {
    current = Math.max(0, Math.min(1, current + direction * 0.02))
    candidate = oklchToRgb(current, chroma, hue)
  }
  return done(candidate) ? candidate : direction > 0 ? WHITE : BLACK
}

type SchemeProfile = {
  surfaceL: number
  surfaceC: number
  surfaceChromaMult: number
  icSurfaceL: number
  icSurfaceC: number
  foregroundL: number
  foregroundC: number
  icForegroundL: number
  icForegroundC: number
  foregroundChromaMult: number
  secondaryL: number
  secondaryC: number
  icSecondaryL: number
  icSecondaryC: number
  secondaryChromaMult: number
  accentL: number
  accentC: number
  borderL: number
  borderC: number
}

// Notion / Cron editorial palette profiles: refined translucent-feeling fills
// framed by crisp 1px hue-tinted borders and luminous/deep hue-matched ink.
const PROFILES: Record<EventAppearanceScheme, SchemeProfile> = {
  light: {
    surfaceL: 0.915,
    surfaceC: 0.056,
    surfaceChromaMult: 0.42,
    icSurfaceL: 0.92,
    icSurfaceC: 0.032,
    foregroundL: 0.25,
    foregroundC: 0.115,
    icForegroundL: 0.17,
    icForegroundC: 0.05,
    foregroundChromaMult: 0.72,
    secondaryL: 0.4,
    secondaryC: 0.072,
    icSecondaryL: 0.24,
    icSecondaryC: 0.04,
    secondaryChromaMult: 0.58,
    accentL: 0.52,
    accentC: 0.21,
    borderL: 0.75,
    borderC: 0.12,
  },
  dark: {
    surfaceL: 0.225,
    surfaceC: 0.068,
    surfaceChromaMult: 0.46,
    icSurfaceL: 0.21,
    icSurfaceC: 0.045,
    foregroundL: 0.94,
    foregroundC: 0.036,
    icForegroundL: 0.97,
    icForegroundC: 0.016,
    foregroundChromaMult: 0.38,
    secondaryL: 0.78,
    secondaryC: 0.045,
    icSecondaryL: 0.92,
    icSecondaryC: 0.02,
    secondaryChromaMult: 0.44,
    accentL: 0.72,
    accentC: 0.2,
    borderL: 0.49,
    borderC: 0.145,
  },
}

export function resolveEventAppearance(input: {
  color: unknown
  scheme: EventAppearanceScheme
  increasedContrast: boolean
}): Readonly<EventAppearance> {
  const normalizedColor = normalizeOpaqueHex(input.color, EventFallbackColor)
  const cacheKey = `${normalizedColor}|${input.scheme}|${input.increasedContrast ? 1 : 0}`
  const cached = appearanceCache.get(cacheKey)
  if (cached !== undefined) return cached

  const source = parseOpaqueHex(normalizedColor) ?? FALLBACK_RGB
  const [sourceL, sourceC, sourceH] = rgbToOklch(source)
  const dark = input.scheme === "dark"
  const canvas = CANVAS_RGB[input.scheme]
  const profile = PROFILES[input.scheme]
  const scaleChroma = (target: number, multiplier: number) =>
    Math.min(target, sourceC * multiplier)
  const lightnessNudge = (sourceL - 0.55) * 0.032

  const targetSurfaceL = Math.max(
    0.18,
    Math.min(
      0.95,
      (input.increasedContrast ? profile.icSurfaceL : profile.surfaceL) +
        lightnessNudge * (dark ? 0.55 : 0.35),
    ),
  )
  const surfaceC = scaleChroma(
    input.increasedContrast ? profile.icSurfaceC : profile.surfaceC,
    profile.surfaceChromaMult,
  )
  const surface = dark
    ? tuneLightness(
        targetSurfaceL,
        surfaceC,
        sourceH,
        1,
        (candidate) =>
          rgbContrast(candidate, canvas) >= DARK_SURFACE_SEPARATION,
      )
    : tuneLightness(
        targetSurfaceL,
        surfaceC,
        sourceH,
        -1,
        (candidate) =>
          rgbContrast(candidate, LIGHT_GROUPED_RGB) >= LIGHT_SURFACE_SEPARATION,
      )

  const textFloor = input.increasedContrast ? 7 : 4.5
  const textDirection: -1 | 1 = dark ? 1 : -1

  const foreground = tuneLightness(
    input.increasedContrast ? profile.icForegroundL : profile.foregroundL,
    scaleChroma(
      input.increasedContrast ? profile.icForegroundC : profile.foregroundC,
      profile.foregroundChromaMult,
    ),
    sourceH,
    textDirection,
    (candidate) => rgbContrast(candidate, surface) >= textFloor,
  )
  const secondaryForeground = tuneLightness(
    input.increasedContrast ? profile.icSecondaryL : profile.secondaryL,
    scaleChroma(
      input.increasedContrast ? profile.icSecondaryC : profile.secondaryC,
      profile.secondaryChromaMult,
    ),
    sourceH,
    textDirection,
    (candidate) => rgbContrast(candidate, surface) >= textFloor,
  )

  const accentFloor = input.increasedContrast ? 4.5 : 3
  const accentL = Math.max(
    0.32,
    Math.min(0.84, profile.accentL + lightnessNudge * 0.45),
  )
  const secondaryBackdrops = ACCENT_SECONDARY_BACKDROPS[input.scheme]
  const accent = tuneLightness(
    accentL,
    scaleChroma(profile.accentC, 1.08),
    sourceH,
    textDirection,
    (candidate) =>
      rgbContrast(candidate, canvas) >= accentFloor &&
      secondaryBackdrops.every(
        (backdrop) => rgbContrast(candidate, backdrop) >= 3,
      ),
  )

  const border = input.increasedContrast
    ? foreground
    : oklchToRgb(profile.borderL, scaleChroma(profile.borderC, 0.8), sourceH)

  return setBounded(
    appearanceCache,
    cacheKey,
    Object.freeze({
      source: rgbToHex(source),
      surface: rgbToHex(surface),
      foreground: rgbToHex(foreground),
      secondaryForeground: rgbToHex(secondaryForeground),
      accent: rgbToHex(accent),
      border: rgbToHex(border),
      outline: rgbToHex(input.increasedContrast ? foreground : accent),
      increasedContrast: input.increasedContrast,
    }),
  )
}

/**
 * The color of an event as the ink of a text or a small control on a page: the hue of its
 * swatch, as dark or as light as the page needs for 4.5:1 (7:1 with increased contrast).
 * `accent` is for the swatch itself, which a student does not read: it stops at 3:1.
 */
export function resolveEventInk(input: {
  color: unknown
  scheme: EventAppearanceScheme
  increasedContrast: boolean
  /** The page behind it, an opaque #RRGGBB. */
  page: string
}): string {
  const normalizedColor = normalizeOpaqueHex(input.color, EventFallbackColor)
  const normalizedPage = normalizeOpaqueHex(
    input.page,
    EventCanvas[input.scheme],
  )
  const cacheKey = `${normalizedColor}|${input.scheme}|${input.increasedContrast ? 1 : 0}|${normalizedPage}`
  const cached = inkCache.get(cacheKey)
  if (cached !== undefined) return cached

  const accent = parseOpaqueHex(resolveEventAppearance(input).accent)!
  const page = parseOpaqueHex(normalizedPage) ?? CANVAS_RGB[input.scheme]
  const floor = input.increasedContrast ? 7 : 4.5
  const [lightness, chroma, hue] = rgbToOklch(accent)
  return setBounded(
    inkCache,
    cacheKey,
    rgbToHex(
      tuneLightness(
        lightness,
        chroma,
        hue,
        input.scheme === "dark" ? 1 : -1,
        (candidate) => rgbContrast(candidate, page) >= floor,
      ),
    ),
  )
}
