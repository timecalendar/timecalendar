import Box from "@mui/material/Box"
import CircularProgress from "@mui/material/CircularProgress"
import { useTranslation } from "react-i18next"

const PageCircularProgress = () => {
  const { t } = useTranslation()
  return (
    <Box
      role="status"
      aria-live="polite"
      sx={{
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        minHeight: "100vh",
      }}
    >
      <CircularProgress size={36} aria-label={t("loading.label")} />
    </Box>
  )
}

export default PageCircularProgress
