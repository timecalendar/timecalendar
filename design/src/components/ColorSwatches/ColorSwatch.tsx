import CheckRounded from "@mui/icons-material/CheckRounded"
import ButtonBase, { type ButtonBaseProps } from "@mui/material/ButtonBase"
import { markOn } from "./markOn"

export type ColorSwatchProps = Omit<ButtonBaseProps, "color" | "children"> & {
  /** The colour it gives, as a hexadecimal value. */
  color: string
  /** Its name, also shown when the mouse stays over it. */
  label: string
  selected: boolean
}

/** One colour of `ColorSwatches`: a ring and a check mark when it is picked. */
export const ColorSwatch = ({
  color,
  label,
  selected,
  ...rest
}: ColorSwatchProps) => (
  <ButtonBase
    role="radio"
    aria-checked={selected}
    aria-label={label}
    title={label}
    {...rest}
    sx={(theme) => {
      const { palette } = theme.vars ?? theme
      const ring = (ringColor: string) =>
        `0 0 0 2px ${palette.bg.raised}, 0 0 0 4px ${ringColor}`
      return {
        flexShrink: 0,
        width: 28,
        height: 28,
        borderRadius: "50%",
        // The high contrast mode of the system would paint every disc the same.
        forcedColorAdjust: "none",
        backgroundColor: color,
        color: markOn(color),
        boxShadow: selected ? ring(color) : "inset 0 0 0 1px rgba(0,0,0,0.12)",
        // The darkest colours would not show around themselves.
        ...(selected &&
          theme.applyStyles("dark", { boxShadow: ring(palette.fg.default) })),
        ...(!selected && {
          "@media (hover: hover)": {
            "&:hover": { boxShadow: ring(palette.border.strong) },
          },
        }),
        // The finger has the space around it too.
        "&::after": { content: '""', position: "absolute", inset: "-6px" },
        // Around the ring of the picked one.
        "&.Mui-focusVisible": {
          outline: `${theme.design.focusRing.width}px solid ${palette.border.focus}`,
          outlineOffset: 5,
        },
        "&.Mui-disabled": { opacity: 0.5 },
      }
    }}
  >
    {selected && <CheckRounded sx={{ fontSize: 16 }} />}
  </ButtonBase>
)
