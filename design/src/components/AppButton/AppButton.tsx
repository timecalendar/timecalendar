import ArrowForwardRounded from "@mui/icons-material/ArrowForwardRounded"
import Button, { type ButtonProps } from "@mui/material/Button"
import type { SxProps, Theme } from "@mui/material/styles"

type SxItem = Exclude<SxProps<Theme>, ReadonlyArray<unknown>>
const toSxArray = (sx?: SxProps<Theme>): ReadonlyArray<SxItem> =>
  sx ? (Array.isArray(sx) ? (sx as ReadonlyArray<SxItem>) : [sx as SxItem]) : []

export type AppButtonProps = ButtonProps & {
  /** Adds a forward arrow that nudges on hover: the primary call to action of a section. */
  forward?: boolean
  /** With `href`: where the link opens. */
  target?: "_blank"
  rel?: string
}

/**
 * The themed MUI Button with TimeCalendar defaults: contained by default, an
 * optional forward arrow. Every MUI Button prop (including `href`, `component`
 * and `loading`) passes through.
 */
export const AppButton = ({
  forward = false,
  variant = "contained",
  endIcon,
  sx,
  ...props
}: AppButtonProps) => (
  <Button
    variant={variant}
    endIcon={
      forward ? <ArrowForwardRounded className="app-button-arrow" /> : endIcon
    }
    sx={[
      {
        "& .app-button-arrow": {
          transition: "transform 160ms cubic-bezier(0.2, 0, 0, 1)",
        },
        "&:hover .app-button-arrow": { transform: "translateX(3px)" },
      },
      ...toSxArray(sx),
    ]}
    {...props}
  />
)
