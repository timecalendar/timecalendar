import {
  DEFAULT_EVENT_COLOR,
  EVENT_COLORS,
} from "@timecalendar/client-core/events"

// The colours of `client-core`, that the website offers too, with their name to
// translate.
export type SwatchPreset = (typeof EVENT_COLORS)[number]["hex"]

export const SWATCH_PRESETS: readonly SwatchPreset[] = EVENT_COLORS.map(
  ({ hex }) => hex,
)

export const DEFAULT_SWATCH = DEFAULT_EVENT_COLOR

type NameKey =
  `personalEvents.color.name.${(typeof EVENT_COLORS)[number]["name"]}`

export const SWATCH_NAME_KEYS = Object.fromEntries(
  EVENT_COLORS.map(({ hex, name }) => [
    hex,
    `personalEvents.color.name.${name}`,
  ]),
) as Record<SwatchPreset, NameKey>
