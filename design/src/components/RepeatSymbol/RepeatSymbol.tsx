import RepeatRounded from "@mui/icons-material/RepeatRounded"
import Box from "@mui/material/Box"

export type RepeatSymbolProps = {
  /** What a screen reader says for it. */
  label: string
  /** For its place and its size: it takes the size and the colour of its text. */
  className?: string
}

/**
 * Says that an event repeats, on its tile. A tile too small for it hides the drawing
 * alone, and the label stays.
 */
export const RepeatSymbol = ({ label, className }: RepeatSymbolProps) => (
  <Box
    component="span"
    role="img"
    aria-label={label}
    className={className}
    sx={{ display: "inline-flex", flexShrink: 0 }}
  >
    <RepeatRounded aria-hidden sx={{ fontSize: "inherit" }} />
  </Box>
)
