import ArrowForwardRounded from "@mui/icons-material/ArrowForwardRounded"
import Button, { type ButtonProps } from "@mui/material/Button"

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
  ...props
}: AppButtonProps) => (
  <Button
    variant={variant}
    endIcon={
      forward ? <ArrowForwardRounded className="app-button-arrow" /> : endIcon
    }
    {...props}
  />
)
