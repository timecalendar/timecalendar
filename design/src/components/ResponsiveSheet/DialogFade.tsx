import Fade, { type FadeProps } from "@mui/material/Fade"
import type { SlideProps } from "@mui/material/Slide"

export type DialogFadeProps = FadeProps & Pick<SlideProps, "direction">

/**
 * How a dialog comes. A drawer gives its transition a direction, which `Fade`
 * would write on the element, and does not move when the page starts with it.
 */
export const DialogFade = ({ direction: _, ...props }: DialogFadeProps) => (
  <Fade {...props} appear />
)
