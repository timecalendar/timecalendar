import Box from "@mui/material/Box"
import Typography from "@mui/material/Typography"
import type { KeyboardEvent } from "react"
import { ColorSwatch } from "./ColorSwatch"

const ARROW_STEPS: Partial<Record<string, number>> = {
  ArrowRight: 1,
  ArrowDown: 1,
  ArrowLeft: -1,
  ArrowUp: -1,
}

const isSameColor = (a: string, b: string) =>
  a.toUpperCase() === b.toUpperCase()

export type ColorSwatchesProps = {
  /** Names the group for screen readers. */
  label: string
  /** The text over the group, unless the title of the sheet already says it. */
  title?: string
  /** A hexadecimal value, in capitals or not. */
  value: string
  onChange: (color: string) => void
  /** Each with its name. */
  colors: readonly { value: string; label: string }[]
  disabled?: boolean
}

/**
 * One colour among a few: a group of radios. Tab goes to the one that is picked,
 * the arrows pick the next one or the one before.
 */
export const ColorSwatches = ({
  label,
  title,
  value,
  onChange,
  colors,
  disabled = false,
}: ColorSwatchesProps) => {
  const picked = colors.findIndex((color) => isSameColor(color.value, value))

  const moveWithArrows = (event: KeyboardEvent<HTMLElement>, index: number) => {
    const step = ARROW_STEPS[event.key]
    if (!step) return
    event.preventDefault()
    const next = (index + step + colors.length) % colors.length
    const swatches = event.currentTarget.parentElement?.children
    ;(swatches?.item(next) as HTMLElement | null)?.focus()
    onChange(colors[next]!.value)
  }

  return (
    <Box>
      {title && (
        <Typography
          variant="label"
          component="p"
          sx={{ mb: 2.5, color: "text.secondary" }}
        >
          {title}
        </Typography>
      )}
      <Box
        role="radiogroup"
        aria-label={label}
        aria-disabled={disabled || undefined}
        // The targets of two discs touch: 28 px and 12 px between them.
        sx={{ display: "flex", flexWrap: "wrap", gap: 3 }}
      >
        {colors.map((color, index) => (
          <ColorSwatch
            key={color.value}
            color={color.value}
            label={color.label}
            selected={index === picked}
            disabled={disabled}
            tabIndex={index === Math.max(picked, 0) ? 0 : -1}
            onClick={() => onChange(color.value)}
            onKeyDown={(event) => moveWithArrows(event, index)}
          />
        ))}
      </Box>
    </Box>
  )
}
