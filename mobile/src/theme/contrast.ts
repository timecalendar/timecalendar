import { Colors, type ThemeColor } from "@/theme/tokens"

export type ContrastFloor = "body" | "ui"

export type ContrastScheme = keyof typeof Colors

export type ContrastPair = {
  scheme: ContrastScheme
  foreground: ThemeColor
  background: ThemeColor
  floor: ContrastFloor
  over?: ThemeColor
}

type PairRow =
  | [foreground: ThemeColor, background: ThemeColor, floor: ContrastFloor]
  | [
      foreground: ThemeColor,
      background: ThemeColor,
      floor: ContrastFloor,
      over: ThemeColor,
    ]

export const contrastFloorRatio: Record<ContrastFloor, number> = {
  body: 4.5,
  ui: 3,
}

function relativeLuminance(hex: string) {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) {
    throw new Error(`contrastRatio needs an opaque 6-digit hex, got ${hex}`)
  }
  const linear = (offset: number) => {
    const channel = parseInt(hex.slice(offset, offset + 2), 16) / 255
    return channel <= 0.04045
      ? channel / 12.92
      : ((channel + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * linear(1) + 0.7152 * linear(3) + 0.0722 * linear(5)
}

export function contrastRatio(foreground: string, background: string) {
  const a = relativeLuminance(foreground)
  const b = relativeLuminance(background)
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
}

const channel = (hex: string, offset: number) =>
  parseInt(hex.slice(offset, offset + 2), 16)

export function composite(fill: string, over: string): string {
  if (!/^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(fill)) {
    throw new Error(`composite needs a 6- or 8-digit hex fill, got ${fill}`)
  }
  if (!/^#[0-9a-f]{6}$/i.test(over)) {
    throw new Error(
      `composite needs an opaque 6-digit hex surface, got ${over}`,
    )
  }
  const alpha = fill.length === 9 ? channel(fill, 7) / 255 : 1
  return `#${[1, 3, 5]
    .map((offset) =>
      Math.round(
        channel(fill, offset) * alpha + channel(over, offset) * (1 - alpha),
      )
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`
}

export function pairBackground(pair: ContrastPair): string {
  const background = Colors[pair.scheme][pair.background]
  return pair.over === undefined
    ? background
    : composite(background, Colors[pair.scheme][pair.over])
}

export function pairRatio(pair: ContrastPair): number {
  return contrastRatio(
    Colors[pair.scheme][pair.foreground],
    pairBackground(pair),
  )
}

const bothSchemes: PairRow[] = [
  ["text", "background", "body"],
  ["text", "backgroundElement", "body"],
  ["text", "backgroundSelected", "body"],
  ["text", "badgeNeutral", "body"],
  ["textSecondary", "background", "body"],
  ["textSecondary", "backgroundElement", "body"],
  ["text", "homeHero", "body"],
  ["homeHeroDate", "homeHero", "body"],
  ["onPrimary", "primaryStrong", "body"],
  ["primaryStrong", "background", "ui"],
  ["primaryStrong", "backgroundGrouped", "ui"],
  ["onDestructive", "destructiveStrong", "body"],
  ["destructiveStrong", "background", "ui"],
  ["destructiveStrong", "backgroundGrouped", "ui"],
  ["actionText", "background", "body"],
  ["actionText", "backgroundElement", "body"],
  ["error", "background", "body"],
  ["error", "backgroundElement", "body"],
  ["destructive", "background", "body"],
  ["destructive", "backgroundElement", "body"],
  ["destructiveAction", "background", "body"],
  ["destructiveAction", "backgroundElement", "body"],
  ["destructiveAction", "backgroundGrouped", "body"],
  ["destructiveAction", "surfaceGrouped", "body"],
  ["destructiveAction", "backgroundSheet", "body"],
  ["destructiveAction", "surfaceSheet", "body"],
  ["onPrimarySoft", "primarySoft", "body", "background"],
  ["onPrimarySoft", "primarySoft", "body", "backgroundElement"],
  ["onPrimarySoft", "primarySoft", "body", "homeHero"],
  ["text", "tabBarFrost", "body", "background"],
  ["text", "tabBarFrost", "body", "backgroundGrouped"],
  ["onPrimarySoft", "tabBarFrost", "body", "background"],
  ["onPrimarySoft", "tabBarFrost", "body", "backgroundGrouped"],
  ["positive", "background", "body"],
  ["positive", "backgroundElement", "body"],
  ["warning", "background", "body"],
  ["warning", "backgroundElement", "body"],
  ["informational", "background", "body"],
  ["informational", "backgroundElement", "body"],
  ["outline", "background", "ui"],
  ["outline", "backgroundElement", "ui"],
  ["outline", "backgroundSelected", "ui"],
  ["text", "backgroundGrouped", "body"],
  ["textSecondary", "backgroundGrouped", "body"],
  ["text", "surfaceGrouped", "body"],
  ["textSecondary", "surfaceGrouped", "body"],
  ["actionText", "surfaceGrouped", "body"],
  ["destructive", "surfaceGrouped", "body"],
  ["error", "surfaceGrouped", "body"],
  ["positive", "surfaceGrouped", "body"],
  ["warning", "surfaceGrouped", "body"],
  ["informational", "surfaceGrouped", "body"],
  ["positive", "positiveSoft", "body", "surfaceGrouped"],
  ["warning", "warningSoft", "body", "surfaceGrouped"],
  ["informational", "informationalSoft", "body", "surfaceGrouped"],
  ["informational", "informationalSoft", "body", "backgroundGrouped"],
  ["destructive", "destructiveSoft", "body", "surfaceGrouped"],
  ["destructive", "destructiveSoft", "body", "backgroundGrouped"],
  ["warning", "warningSoft", "ui", "backgroundGrouped"],
  ["positive", "positiveSoft", "ui", "backgroundGrouped"],
  ["outline", "surfaceGrouped", "ui"],
  ["onPrimarySoft", "primarySoft", "body", "surfaceGrouped"],
  ["onPrimarySoft", "primarySoft", "body", "backgroundGrouped"],
  ["text", "backgroundSheet", "body"],
  ["textSecondary", "backgroundSheet", "body"],
  ["error", "backgroundSheet", "body"],
  ["text", "surfaceSheet", "body"],
  ["textSecondary", "surfaceSheet", "body"],
  ["text", "selectedSheet", "body"],
  ["textSecondary", "selectedSheet", "body"],
  ["error", "surfaceSheet", "body"],
  ["actionText", "surfaceSheet", "ui"],
  ["onPrimarySoft", "surfaceSheet", "body"],
  ["onPrimarySoft", "selectedSheet", "body"],
  ["outline", "surfaceSheet", "ui"],
  ["onPrimarySoft", "primarySoft", "body", "surfaceSheet"],
  ["onErrorSurface", "errorSurface", "body", "backgroundSheet"],
  ["error", "errorSurface", "ui", "backgroundSheet"],
  ["onErrorSurface", "errorSurface", "body", "background"],
  ["onErrorSurface", "errorSurface", "body", "backgroundGrouped"],
  ["onErrorSurface", "errorSurface", "body", "surfaceGrouped"],
  ["error", "errorSurface", "ui", "background"],
  ["error", "errorSurface", "ui", "backgroundGrouped"],
  ["error", "errorSurface", "ui", "surfaceGrouped"],
  ["actionText", "errorSurface", "body", "background"],
  ["actionText", "errorSurface", "body", "backgroundGrouped"],
  ["calendarDate", "calendarChrome", "body"],
  ["calendarWeekday", "calendarChrome", "body"],
  ["calendarWeekday", "calendarCanvas", "body"],
  ["actionText", "calendarChrome", "body"],
  ["primary", "calendarCanvas", "ui"],
  ["primary", "calendarChrome", "ui"],
  ["text", "calendarChrome", "body"],
]

const perScheme: Record<ContrastScheme, PairRow[]> = {
  light: [
    ["primary", "background", "ui"],
    ["onPrimary", "primary", "ui"],
    ["text", "primarySoft", "body", "background"],
    ["textSecondary", "primarySoft", "body", "background"],
    ["actionText", "primarySoft", "ui", "background"],
  ],
  dark: [
    ["primary", "background", "body"],
    ["logoSurface", "background", "ui"],
    ["text", "primarySoft", "body", "backgroundElement"],
    ["textSecondary", "primarySoft", "body", "backgroundElement"],
    ["actionText", "primarySoft", "ui", "backgroundElement"],
  ],
}

export const documentedContrastPairs: readonly ContrastPair[] = (
  ["light", "dark"] as const
).flatMap((scheme) =>
  [...bothSchemes, ...perScheme[scheme]].map(
    ([foreground, background, floor, over]) => ({
      scheme,
      foreground,
      background,
      floor,
      ...(over === undefined ? {} : { over }),
    }),
  ),
)
