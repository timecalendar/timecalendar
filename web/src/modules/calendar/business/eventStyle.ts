import type { Theme } from "@mui/material/styles"
import type { CSSProperties } from "react"
import { resolveEventAppearances } from "@/design/color/eventAppearance"

// Every course tile shares one static Emotion class; its colours arrive as CSS
// custom properties on the element, so a timetable of 40 colours never emits 40
// stylesheets. Appearances are memoised per colour (the OKLCH fit is not free).

const cache = new Map<string, CSSProperties>()

/** The `--tc-ev-*` custom properties of one event colour, both schemes. */
export function eventColorVars(color: string): CSSProperties {
  const cached = cache.get(color)
  if (cached) return cached
  const { light, dark } = resolveEventAppearances(color)
  const vars = {
    "--tc-ev-bg": light.surface,
    "--tc-ev-fg": light.foreground,
    "--tc-ev-fg2": light.secondaryForeground,
    "--tc-ev-accent": light.accent,
    "--tc-ev-border": light.border,
    "--tc-ev-bg-dark": dark.surface,
    "--tc-ev-fg-dark": dark.foreground,
    "--tc-ev-fg2-dark": dark.secondaryForeground,
    "--tc-ev-accent-dark": dark.accent,
    "--tc-ev-border-dark": dark.border,
  } as CSSProperties
  cache.set(color, vars)
  return vars
}

/**
 * Binds `--ev-*` to the scheme's values; styles after it read only `--ev-*`.
 * One static sx item (never an array), so every tile shares the class.
 */
export const eventVarsSx = (theme: Theme) => ({
  "--ev-bg": "var(--tc-ev-bg)",
  "--ev-fg": "var(--tc-ev-fg)",
  "--ev-fg2": "var(--tc-ev-fg2)",
  "--ev-accent": "var(--tc-ev-accent)",
  "--ev-border": "var(--tc-ev-border)",
  ...theme.applyStyles("dark", {
    "--ev-bg": "var(--tc-ev-bg-dark)",
    "--ev-fg": "var(--tc-ev-fg-dark)",
    "--ev-fg2": "var(--tc-ev-fg2-dark)",
    "--ev-accent": "var(--tc-ev-accent-dark)",
    "--ev-border": "var(--tc-ev-border-dark)",
  }),
})

/** French labels of the course types. */
export const EVENT_TYPE_LABELS = {
  cm: "CM",
  td: "TD",
  tp: "TP",
  tp2: "TP",
  project: "Projet",
  exam: "Examen",
  class: "Cours",
} as const
