import { contrastRatio } from "@/theme/contrast"
import { Colors } from "@/theme/tokens"

export const EventFallbackColor = "#64748B"

export type EventAppearanceScheme = "light" | "dark"

/**
 * The canvas each scheme's tiles sit on. Dark tiles composite over the dark
 * grid surface (`backgroundElement`, #212225), not pure black: compositing over
 * black made muted/dark sources (the slate fallback, navy) render as dark as,
 * or darker than, the grid they sit on.
 */
export const EventCanvas: Readonly<Record<EventAppearanceScheme, string>> =
  Object.freeze({
    light: "#FFFFFF",
    dark: Colors.dark.backgroundElement.toUpperCase(),
  })

/** Minimum luminance separation between a dark-mode tile and its canvas. */
export const DARK_SURFACE_SEPARATION = 1.35

export interface EventAppearance {
  source: string
  surface: string
  foreground: string
  accent: string
  outline: string
  increasedContrast: boolean
}

type Rgb = readonly [number, number, number]

const BLACK: Rgb = [0, 0, 0]
const WHITE: Rgb = [255, 255, 255]

function parseOpaqueHex(value: unknown): Rgb | undefined {
  if (typeof value !== "string" || !/^#[0-9A-F]{6}$/i.test(value))
    return undefined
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

/**
 * Every surface a tile's stripe/outline must separate from (WCAG 1.4.11, 3:1):
 * its compositing canvas, plus the light grid (`backgroundElement`, #F0F0F3)
 * the calendar paints light tiles on and the pure-black dark list background.
 */
const ACCENT_BACKDROPS: Record<EventAppearanceScheme, readonly Rgb[]> = {
  light: [CANVAS_RGB.light, parseOpaqueHex(Colors.light.backgroundElement)!],
  dark: [CANVAS_RGB.dark, parseOpaqueHex(Colors.dark.background)!],
}

function rgbToHex(rgb: Rgb): string {
  return `#${rgb.map((channel) => Math.round(channel).toString(16).padStart(2, "0")).join("")}`.toUpperCase()
}

function compositeRgb(foreground: Rgb, background: Rgb, alpha: number): Rgb {
  return foreground.map((channel, index) =>
    Math.round(channel * alpha + background[index]! * (1 - alpha)),
  ) as unknown as Rgb
}

function rgbContrast(left: Rgb, right: Rgb): number {
  return contrastRatio(rgbToHex(left), rgbToHex(right))
}

function contrastingEndpoint(background: Rgb): Rgb {
  return rgbContrast(BLACK, background) >= rgbContrast(WHITE, background)
    ? BLACK
    : WHITE
}

/** Blends `from` toward `target` in 5% steps until `done` holds. */
function blendUntil(
  from: Rgb,
  target: Rgb,
  done: (candidate: Rgb) => boolean,
): Rgb {
  let candidate = from
  for (let step = 5; !done(candidate) && step <= 100; step += 5) {
    candidate = compositeRgb(target, from, step / 100)
  }
  return candidate
}

function opposite(endpoint: Rgb): Rgb {
  return endpoint === BLACK ? WHITE : BLACK
}

export function resolveEventAppearance(input: {
  color: unknown
  scheme: EventAppearanceScheme
  increasedContrast: boolean
}): Readonly<EventAppearance> {
  const source = parseOpaqueHex(input.color) ?? FALLBACK_RGB
  const dark = input.scheme === "dark"
  const canvas = CANVAS_RGB[input.scheme]
  const tint = compositeRgb(
    source,
    canvas,
    dark
      ? input.increasedContrast
        ? 0.3
        : 0.45
      : input.increasedContrast
        ? 0.2
        : 0.35,
  )
  // Dark tiles must read as a raised plate on the grid: lift toward white
  // until the tile separates from the canvas it sits on.
  const lifted = dark
    ? blendUntil(
        tint,
        WHITE,
        (candidate) =>
          rgbContrast(candidate, canvas) >= DARK_SURFACE_SEPARATION,
      )
    : tint
  // Text floor: 4.5:1, 7:1 under increased contrast. When the nearest endpoint
  // still misses it (mid-luminance surfaces), push the surface away from it.
  const textFloor = input.increasedContrast ? 7 : 4.5
  const nearest = contrastingEndpoint(lifted)
  const surface = blendUntil(
    lifted,
    opposite(nearest),
    (candidate) => rgbContrast(nearest, candidate) >= textFloor,
  )
  const foreground = contrastingEndpoint(surface)
  // The stripe/outline is the tile's boundary against the canvas: move the
  // source toward whichever endpoint contrasts the canvas until it clears 3:1
  // against the canvas and every other backdrop the tile is shown on.
  const backdrops = ACCENT_BACKDROPS[input.scheme]
  const accent = blendUntil(source, contrastingEndpoint(canvas), (candidate) =>
    backdrops.every((backdrop) => rgbContrast(candidate, backdrop) >= 3),
  )
  return Object.freeze({
    source: rgbToHex(source),
    surface: rgbToHex(surface),
    foreground: rgbToHex(foreground),
    accent: rgbToHex(accent),
    outline: rgbToHex(input.increasedContrast ? foreground : accent),
    increasedContrast: input.increasedContrast,
  })
}
