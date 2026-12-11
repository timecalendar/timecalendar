import { useTheme } from "@mui/material/styles"
import useMediaQuery from "@mui/material/useMediaQuery"

/** Phone layout: below the theme's `md` breakpoint. */
export function useIsMobile() {
  const theme = useTheme()
  return useMediaQuery(theme.breakpoints.down("md"), { noSsr: true })
}
