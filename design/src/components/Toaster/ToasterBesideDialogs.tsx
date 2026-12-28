import GlobalStyles from "@mui/material/GlobalStyles"
import type { Theme } from "@mui/material/styles"
import { Toaster, type ToasterProps } from "sonner"
import { useToastsBesideDialogs } from "./useToastsBesideDialogs"

const OPEN_BACKDROP = '.MuiBackdrop-root[style*="opacity: 1"]'

const styles = (theme: Theme) => {
  const { fg } = (theme.vars ?? theme).palette
  return {
    // Sonner draws a dark ring, on toasts that are dark.
    "[data-sonner-toaster] [data-sonner-toast][data-styled] [data-button]:focus-visible":
      {
        boxShadow: `0 0 0 2px ${fg.default}, 0 0 0 4px ${fg.inverse}`,
      },
    // On phones a sheet has its buttons at the foot of the screen, where the
    // toasts are: they go to the top while one is open. A backdrop loses its
    // opacity as soon as its sheet closes, so the message of a sheet that
    // closes stays at the foot.
    [theme.breakpoints.down("sm")]: {
      [`body:has(${OPEN_BACKDROP} ~ [aria-modal="true"], ${OPEN_BACKDROP} ~ * [aria-modal="true"]) [data-sonner-toaster]`]:
        {
          translate:
            "0 calc(var(--front-toast-height) + 2 * var(--mobile-offset-bottom) - 100dvh)",
          // On the way up alone: a new message must not cross the screen.
          transition: "translate 200ms",
          "@media (prefers-reduced-motion: reduce)": { transition: "none" },
        },
    },
  }
}

/** Sonner's toasts, seen and reached while a dialog is open too. */
export const ToasterBesideDialogs = (props: ToasterProps) => {
  const ref = useToastsBesideDialogs()
  return (
    <>
      <GlobalStyles styles={styles} />
      <Toaster ref={ref} {...props} />
    </>
  )
}
