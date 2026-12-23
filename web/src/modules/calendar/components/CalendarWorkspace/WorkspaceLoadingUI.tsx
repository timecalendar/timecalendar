import { keyframes } from "@mui/material/styles"
import Box from "@mui/material/Box"
import CircularProgress from "@mui/material/CircularProgress"
import { useTranslation } from "react-i18next"

const appear = keyframes({ to: { opacity: 1 } })

/**
 * While the saved timetable is read. That takes an instant: the spinner only
 * shows when it does not, so that it never flashes.
 */
export function WorkspaceLoadingUI() {
  const { t } = useTranslation("calendar")
  return (
    <Box
      component="main"
      sx={{
        flex: 1,
        display: "grid",
        placeItems: "center",
        opacity: 0,
        animation: `${appear} 200ms ease 400ms forwards`,
      }}
    >
      <Box role="status">
        <CircularProgress size={28} aria-label={t("storage.loading")} />
      </Box>
    </Box>
  )
}
