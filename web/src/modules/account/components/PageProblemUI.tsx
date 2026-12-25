import Alert from "@mui/material/Alert"

const focus = (alert: HTMLElement | null) => alert?.focus()

/**
 * Why a page is still there after its button. Shown again after each try, and
 * takes the focus then: the button could not keep it while it was running.
 */
export function PageProblemUI({ children }: { children: string }) {
  return (
    <Alert
      ref={focus}
      tabIndex={-1}
      severity="error"
      sx={{ textAlign: "start", outline: "none" }}
    >
      {children}
    </Alert>
  )
}
